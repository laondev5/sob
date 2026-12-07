import { loadEnv } from "./_env";

loadEnv();

/**
 * Creates a cohort, because nothing else in the product can.
 *
 * Not one screen writes to `cohorts` — there is no create form, no server action,
 * no route: the only other insert in the repository is `scripts/seed.ts`, which
 * also invents students, facilitators and news articles. That makes this the
 * production counterpart of `create-admin.ts`, for the same reason: `/apply` reads
 * the cohort row to decide whether applications are open, so without a cohort the
 * programme has no admissions at all — and `/admin/settings` prints "Create a
 * cohort to open applications" while providing no way to do it.
 *
 * Every value that reaches the public is required rather than guessed. The script
 * refuses to invent a date, because a wrong `regCloseAt` is a deadline printed on
 * the apply form and quoted to applicants. `YYYY-MM-DD` with no clock is that day
 * at 00:00 in Lagos, which is how the portal renders it.
 *
 *   COHORT_YEAR=2027 COHORT_STARTS=2027-02-01 COHORT_ENDS=2027-10-31 \
 *   REG_OPEN=2026-12-08 REG_CLOSE=2027-01-15 BOOTSTRAP_ACTOR=you@example.org \
 *   pnpm db:cohort --check
 *
 * Drop `--check` to write it. The cohort lands as `draft`, which keeps
 * `registrationState()` answering `not_started`; `COHORT_STATUS=open` is refused
 * until you also pass `COHORT_CONFIRM=open`, because that flag alone opens the
 * public form.
 */
const CHECK = process.argv.includes("--check");
const REQUIRED_DATES = ["COHORT_STARTS", "COHORT_ENDS", "REG_OPEN", "REG_CLOSE"] as const;

function fail(message: string): never {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

/** Accepts `2027-02-01` or a full ISO stamp, and treats a bare date as Lagos midday. */
function dateOnly(value: string | undefined, name: string): Date {
  if (!value) fail(`${name} is required. A cohort without dates cannot be edited later: there is no cohort screen in /admin.`);
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]([\d:.]+)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(value.trim());
  if (!match) fail(`${name}="${value}" is not a date. Use YYYY-MM-DD.`);
  const [, y, m, d, time, zone] = match;
  // A date with no clock is a *deadline in Lagos*, not a UTC midnight. Lagos is
  // UTC+1 all year, so 00:00 Lagos is 23:00 UTC the previous day.
  const iso = time && zone
    ? value.replace(" ", "T")
    : `${y}-${m}-${d}T${time ?? "00:00:00"}+01:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) fail(`${name}="${value}" is not a real date.`);
  return parsed;
}

/** Lagos wall-clock day, so what is printed is what the portal will show. */
function lagosDay(value: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

const year = Number(process.env.COHORT_YEAR);
if (!Number.isInteger(year) || year < 2000 || year > 2100) {
  fail(`COHORT_YEAR must be a four-digit year (got "${process.env.COHORT_YEAR ?? ""}").`);
}

const startsAt = dateOnly(process.env.COHORT_STARTS, "COHORT_STARTS");
const endsAt = dateOnly(process.env.COHORT_ENDS, "COHORT_ENDS");
const regOpenAt = dateOnly(process.env.REG_OPEN, "REG_OPEN");
const regCloseAt = dateOnly(process.env.REG_CLOSE, "REG_CLOSE");

if (regOpenAt >= regCloseAt) fail("REG_OPEN must be before REG_CLOSE — the apply form shows both.");
if (startsAt >= endsAt) fail("COHORT_STARTS must be before COHORT_ENDS.");

/** Kept as one list so the accepted values and the runtime check cannot drift. */
const STATUSES = ["draft", "open", "active", "completed"] as const;
type CohortStatus = (typeof STATUSES)[number];
const status: CohortStatus = (process.env.COHORT_STATUS ?? "draft") as CohortStatus;
if (!STATUSES.includes(status)) fail(`COHORT_STATUS="${process.env.COHORT_STATUS}" is not one of ${STATUSES.join("|")}.`);
if (status !== "draft" && process.env.COHORT_CONFIRM !== status) {
  fail(
    `COHORT_STATUS=${status} publishes itself: "open" makes /apply accept submissions from strangers on these dates. ` +
      `Pass COHORT_CONFIRM=${status} too when you have read the dates back.`,
  );
}

/** Grounded in docs/product/requirements.md §Programme, not invented. */
const name = process.env.COHORT_NAME?.trim() || `Cohort C${year}`;
const idFormat = process.env.COHORT_ID_FORMAT?.trim() || `SOB/C{year}/{seq:3}`;
if (!idFormat.includes("{seq")) fail("COHORT_ID_FORMAT must contain {seq} or registration ids will collide.");

/** A date with no clock lands at 00:00, which closes applications a day early in a human's eyes. */
const REG_CLOSE_BARE = /^\d{4}-\d{2}-\d{2}$/.test(process.env.REG_CLOSE?.trim() ?? "");
const months = (endsAt.getTime() - startsAt.getTime()) / (1000 * 60 * 60 * 24 * 30.44);
const warnings: string[] = [];
if (months < 8 || months > 10) warnings.push(`the programme spans ${months.toFixed(1)} months; the requirement is nine.`);
if (regCloseAt > startsAt) warnings.push("REG_CLOSE is after COHORT_STARTS — people would be admitted after classes begin.");
if (regOpenAt > startsAt) warnings.push("REG_OPEN is after COHORT_STARTS — the cohort runs before anyone can apply.");

async function main() {
  const { collections } = await import("../src/lib/db/collections");
  const { audit } = await import("../src/lib/audit");
  const { cohorts, users } = await collections();

  const actorEmail = process.env.BOOTSTRAP_ACTOR?.trim().toLowerCase();
  if (!actorEmail) fail("BOOTSTRAP_ACTOR is required: it is the email the audit row names as responsible for this cohort.");
  const actor = await users.findOne({ email: actorEmail });
  if (!actor) fail(`BOOTSTRAP_ACTOR=${actorEmail} is not a user in this database, so the change would have no author.`);
  if (!["admin", "super_admin", "reviewer"].includes(String(actor.role))) {
    fail(`BOOTSTRAP_ACTOR=${actorEmail} has role "${String(actor.role)}". A cohort is a staff decision.`);
  }

  const clash = await cohorts.findOne({ year });
  if (clash && !process.env.COHORT_REPLACE) {
    fail(
      `a cohort for ${year} already exists ("${clash.name}", ${clash.status}, applications ` +
        `${lagosDay(clash.regOpenAt)} → ${lagosDay(clash.regCloseAt)}). Pass COHORT_REPLACE=1 to overwrite that row.`,
    );
  }

  const doc = {
    name,
    year,
    startsAt,
    endsAt,
    regOpenAt,
    regCloseAt,
    status,
    idFormat,
    certSerialFormat: process.env.COHORT_CERT_FORMAT?.trim() || `SOB-${year}-{seq:3}`,
    createdAt: clash?.createdAt instanceof Date ? clash.createdAt : new Date(),
  };

  console.log(`\nDatabase  ${(process.env.MONGODB_DB ?? "sob")} @ ${process.env.MONGODB_URI?.split("@").pop() ?? "default"}`);
  console.log(`Author    ${actorEmail} (${String(actor.role)})`);
  console.log(`Mode      ${CHECK ? "check only — nothing is written" : clash ? "REPLACING an existing cohort" : "inserting"}`);
  console.log(`Dates are shown in Lagos time, which is how /apply, the emails and the portal print them.\n`);
  console.table({
    name: doc.name,
    year: doc.year,
    status: doc.status,
    "runs from": lagosDay(doc.startsAt),
    "runs until": lagosDay(doc.endsAt),
    "applications open": lagosDay(doc.regOpenAt),
    "applications close": lagosDay(doc.regCloseAt),
    "registration id": doc.idFormat,
  });
  for (const warning of warnings) console.log(`⚠ ${warning}`);
  if (status === "draft") console.log("○ status=draft → /apply stays closed and answers \"not_started\" until you change it.");
  if (REG_CLOSE_BARE) {
    console.log(`○ REG_CLOSE was a bare date, so applications close at 00:00 in Lagos on ${lagosDay(regCloseAt)} — the *start* of that day. Pass REG_CLOSE=${lagosDay(regCloseAt)}T23:59:59+01:00 to mean the end of it.`);
  }

  if (CHECK) {
    console.log("\n✓ everything validated. Re-run without --check to write it.\n");
    return;
  }

  const written = clash
    ? await cohorts.updateOne({ _id: clash._id }, { $set: doc })
    : await cohorts.insertOne(doc);
  const entityId = String(clash?._id ?? (written as { insertedId?: unknown }).insertedId);
  await audit({
    actor: { user: { id: String(actor._id), email: String(actor.email), role: actor.role as never } },
    action: clash ? "cohort.update" : "cohort.create",
    entity: "cohort",
    entityId,
    before: clash ? { name: clash.name, status: clash.status, startsAt: clash.startsAt, endsAt: clash.endsAt, regOpenAt: clash.regOpenAt, regCloseAt: clash.regCloseAt } : null,
    after: { ...doc, startsAt: doc.startsAt.toISOString(), endsAt: doc.endsAt.toISOString(), regOpenAt: doc.regOpenAt.toISOString(), regCloseAt: doc.regCloseAt.toISOString() },
  });

  console.log(`\n✓ cohort ${clash ? "updated" : "created"}: ${entityId}\n`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);

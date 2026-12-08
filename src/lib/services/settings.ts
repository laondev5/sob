import "server-only";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { programmeSetting, type ProgrammeSetting } from "./programme";
import type { CohortDoc } from "@/lib/db/types";

/**
 * Every switch the platform actually reads, in one place, so an admin page can
 * say *who consumes this value* next to it. A setting nobody can explain is how a
 * wrong number becomes a mystery three months later.
 *
 * Two stores exist today:
 *  - `settings` key `programme` — one document for the whole platform.
 *  - `settings` key `results:<cohortId>` — one per cohort, written by
 *    `setPublicationDate()` in `services/results.ts`.
 *
 * The registration window is *not* a settings key: `registrationState()` reads
 * `cohorts.regOpenAt/regCloseAt/status`. It is surfaced here as a read-only
 * explanation of that fact rather than a second editable copy that could disagree
 * with the cohort row.
 */

export const PROGRAMME_SETTING_KEY = "programme";
export const resultsSettingKey = (cohortId: string) => `results:${cohortId}`;

export type SettingConsumer = {
  /** Where the value is read, as a path someone can grep for. */
  code: string;
  /** Human sentence: what changes if you edit this. */
  effect: string;
};

export type ProgrammeSettingField = {
  key: keyof ProgrammeSetting;
  label: string;
  hint: string;
  kind: "text" | "email" | "number" | "timezone";
  consumers: SettingConsumer[];
};

export const PROGRAMME_FIELDS: ProgrammeSettingField[] = [
  {
    key: "name",
    label: "Programme name",
    hint: "Used in page metadata and the assistant's grounding brief.",
    kind: "text",
    consumers: [
      { code: "src/app/(public)/layout.tsx", effect: "Public site metadata title." },
      { code: "src/lib/ai/context.ts", effect: "System brief for the programme assistant." },
    ],
  },
  {
    key: "timezone",
    label: "Programme timezone",
    hint: "Label only. All formatting is pinned to Africa/Lagos in code, so changing this does not move a class time.",
    kind: "timezone",
    consumers: [
      { code: "src/lib/utils.ts · formatWat()", effect: "Every date the portal prints (hard-coded WAT)." },
      { code: "src/lib/jobs/tick.ts", effect: "Cron jobs are evaluated in Africa/Lagos regardless." },
    ],
  },
  {
    key: "contactEmail",
    label: "Contact address",
    hint: "Appears in transactional emails as the reply-to-here-if-wrong address.",
    kind: "email",
    consumers: [
      { code: "src/app/(public)/layout.tsx · page.tsx · programme/page.tsx", effect: "Every address printed on the public site: footer, the FAQ contact card and the no-cohort notice." },
      { code: "src/lib/services/applications.ts", effect: "Footer of the application-received email." },
      { code: "src/lib/ai/context.ts", effect: "Address the assistant quotes when asked how to reach the office." },
    ],
  },
  {
    key: "checkInOpenMinutes",
    label: "Check-in opens (minutes before class)",
    hint: "How early a student may mark themselves present. The cron reminder uses its own fixed 10-minute lead until it reads this key.",
    kind: "number",
    consumers: [
      { code: "src/lib/services/attendance.ts · checkInWindow()", effect: "Opens the self check-in window on the class page." },
      {
        code: "src/lib/jobs/reminders.ts · CHECKIN_OPEN_BEFORE_MS",
        effect:
          "The 'Check-in is open' push notification still fires off a hard-coded 10 minutes. Set this to anything else and the in-app window moves before the notice does.",
      },
    ],
  },
  {
    key: "checkInCloseMinutes",
    label: "Check-in closes (minutes after class ends)",
    hint: "Past this, the cron tick marks anyone who never checked in as absent.",
    kind: "number",
    consumers: [
      { code: "src/lib/services/attendance.ts · settleClosedSessions()", effect: "Decides when a finished class is settled and absences recorded — run by the Cloudflare cron tick." },
      { code: "src/lib/services/attendance.ts · checkInWindow()", effect: "Closes the student's check-in button." },
    ],
  },
];

export type ResultsGateRow = {
  cohortId: string;
  cohortName: string;
  year: number;
  /** Explicit override from the settings document, if the office set one. */
  overrideAt: Date | null;
  /** What the gate falls back to when there is no override. */
  fallbackAt: Date | null;
  fallbackSource: string;
};

/**
 * One row per cohort for the settings page: the override, and what would happen
 * without it. Reading the assessments here mirrors `resultsPublicationGate()` so
 * the page cannot claim a date the gate will not use.
 */
export async function resultsGates(now = new Date()): Promise<ResultsGateRow[]> {
  const { settings, cohorts, assessments } = await collections();
  const rows = await cohorts.find({}).sort({ year: -1 }).limit(20).toArray();
  const keys = rows.map((row) => resultsSettingKey(String(row._id)));
  const docs = keys.length ? await settings.find({ key: { $in: keys } }).toArray() : [];
  const byKey = new Map(docs.map((doc) => [doc.key, doc]));

  return Promise.all(
    rows.map(async (cohort) => {
      const id = String(cohort._id);
      const doc = byKey.get(resultsSettingKey(id));
      const raw = (doc?.value as { publishAt?: string } | undefined)?.publishAt;
      const overrideAt = raw ? new Date(raw) : null;
      const valid = overrideAt && !Number.isNaN(overrideAt.getTime()) ? overrideAt : null;
      const last = valid
        ? null
        : await assessments
            .find({ cohortId: cohort._id! })
            .sort({ publishResultsAt: -1 })
            .limit(1)
            .next();
      return {
        cohortId: id,
        cohortName: cohort.name,
        year: cohort.year,
        overrideAt: valid,
        fallbackAt: last?.publishResultsAt ?? null,
        fallbackSource: last ? `${last.title} · publish-results date` : "No assessment scheduled",
      };
    }),
  );
}

/** Registration window straight off the cohort row — read-only on the settings page. */
export function registrationWindow(cohort: CohortDoc | null) {
  if (!cohort) return null;
  return {
    status: cohort.status,
    opensAt: cohort.regOpenAt,
    closesAt: cohort.regCloseAt,
    code: "src/lib/services/applications.ts · registrationState()",
    effect:
      "The public apply form and its submit action both gate on this. It lives on the cohort document, not in settings, so editing it here would create a second source of truth.",
  };
}

export async function readProgrammeSetting(): Promise<ProgrammeSetting> {
  return programmeSetting();
}

/**
 * Whole-document write. The unique index on `settings.key` makes the upsert safe
 * against two admins saving at once — last write wins on one document, and the
 * audit row carries the before/after, so a collision is visible rather than silent.
 */
export async function writeProgrammeSetting(value: ProgrammeSetting): Promise<ProgrammeSetting> {
  const { settings } = await collections();
  const now = new Date();
  await settings.updateOne(
    { key: PROGRAMME_SETTING_KEY },
    { $set: { key: PROGRAMME_SETTING_KEY, value, updatedAt: now } },
    { upsert: true },
  );
  return value;
}

/** Returns the ObjectId even when the caller only has a hex string. */
export function asObjectId(id: string) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

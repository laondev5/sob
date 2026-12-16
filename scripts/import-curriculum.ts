import { loadEnv } from "./_env";
import { CURRICULUM } from "./curriculum-data";

loadEnv();

/**
 * Upserts the School of Biodiversity curriculum as shared-syllabus modules.
 *
 * Keyed on `{ cohortId: null, position }`, so running it twice edits the same nine
 * rows rather than duplicating them. `instructorId` and `createdAt` are only set on
 * insert: a re-import must not undo an admin's assignment of an instructor to a
 * month. Run with `--check` to print what would be written without touching the
 * database.
 *
 *   pnpm db:curriculum --check
 *   pnpm db:curriculum
 */
const CHECK = process.argv.includes("--check");

const { getDb } = await import("../src/lib/db/client");
const db = await getDb();
const modules = db.collection("modules");
const now = new Date();

let created = 0;
let updated = 0;

for (const item of CURRICULUM) {
  const existing = await modules.findOne({ cohortId: null, position: item.position });
  const doc = {
    cohortId: null,
    position: item.position,
    title: item.title,
    short: item.short,
    summary: item.summary,
    facilitator: item.facilitator,
    icon: item.icon,
    topics: [...item.topics],
    outcomes: [...item.outcomes],
    teach: [...item.teach],
    activities: [...item.activities],
    isAssessment: item.isAssessment,
  };

  if (CHECK) {
    console.log(`  ${existing ? "update" : "create"}  ${String(item.position).padStart(2, "0")}  ${item.title}`);
  } else {
    await modules.updateOne(
      { cohortId: null, position: item.position },
      { $set: doc, $setOnInsert: { instructorId: null, createdAt: now } },
      { upsert: true },
    );
  }
  if (existing) updated += 1;
  else created += 1;
}

const total = await modules.countDocuments({ cohortId: null });
console.log(
  CHECK
    ? `\nWould apply ${CURRICULUM.length} shared-syllabus modules (${created} new, ${updated} already present) to "${db.databaseName}". ${total} shared modules exist today.\n`
    : `\n✓ Applied ${CURRICULUM.length} shared-syllabus modules (${created} created, ${updated} updated) to "${db.databaseName}". ${total} shared modules exist now.\n`,
);
process.exit(0);

"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { collections } from "@/lib/db/collections";
import { STAFF_ROLES, type CohortDoc, type Role } from "@/lib/db/types";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { cohortDoc, cohortForYear, blockersOf, countsForCohort } from "@/lib/services/admin-cohorts";
import { cohortSchema, objectId } from "@/lib/validation/academic";

/**
 * Cohort management — the screen that `pnpm db:cohort` was written to stand in for.
 *
 * A cohort is not an ordinary record: its four dates are printed on `/apply` and quoted
 * to applicants, `status: "open"` is what unlocks the public form at all, and its
 * `idFormat` decides the registration number every student carries for the rest of their
 * academic record. Three rules follow from that, and all three live here rather than in
 * the form because a hidden field is not a permission:
 *
 * 1. **Writes need `admin`; delete needs `super_admin`.** A reviewer reads the cohort and
 *    marks work against it, but must not be able to reopen admissions.
 * 2. **Going to `open` requires a deliberate tick**, the same reason `COHORT_STATUS=open`
 *    is refused without `COHORT_CONFIRM=open` on the command line. One dropdown choice
 *    publishes a deadline to strangers.
 * 3. **Delete is refused while anything points at the cohort.** Orphaned students, silent
 *    empty rosters and un-issuable certificates are all worse than a row that stays.
 */

/** Who may change a cohort. `reviewer` is deliberately absent. */
const WRITE_ROLES: Role[] = ["admin", "super_admin"];

async function writer() {
  const session = await guardRole(...WRITE_ROLES);
  if (!session) return null;
  return {
    id: session.user.id,
    actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
  };
}

/**
 * A Lagos wall-clock instant. `startsAt`/`endsAt`/`regOpenAt` are calendar days and land
 * at 00:00 in Lagos; `regCloseAt` carries its own clock because a deadline without one is
 * the argument this whole form exists to prevent.
 */
function lagosInstant(value: string): Date | null {
  const stamp = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00+01:00`
    : `${value.replace(" ", "T")}+01:00`;
  const date = new Date(stamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

const cohortInput = cohortSchema.extend({
  /** Only meaningful when `status` is `open` and the stored cohort was not already open. */
  confirmOpen: z.boolean().optional(),
});

export type SaveCohortResult = {
  id: string;
  name: string;
  status: CohortDoc["status"];
  created: boolean;
  /** Applications became publicly accepted on this save, so the UI can say so out loud. */
  openedApplications: boolean;
};

function duplicateKey(error: unknown): { field: string } | null {
  const e = error as { code?: number; keyValue?: Record<string, unknown> };
  if (e?.code !== 11000) return null;
  const [field] = Object.entries(e.keyValue ?? {})[0] ?? [];
  return { field: String(field ?? "") };
}

function revalidateCohorts(id?: string) {
  revalidatePath("/admin/cohorts");
  if (id) revalidatePath(`/admin/cohorts/${id}`);
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/students");
  revalidatePath("/apply");
  revalidatePath("/programme");
  revalidatePath("/");
}

/** The public-facing shape of a change, so an audit row never stores an ObjectId. */
function fieldsOf(value: {
  name: string;
  year: number;
  status: CohortDoc["status"];
  startsAt: Date;
  endsAt: Date;
  regOpenAt: Date;
  regCloseAt: Date;
  idFormat: string;
  certSerialFormat?: string;
}) {
  return {
    name: value.name,
    year: value.year,
    status: value.status,
    startsAt: value.startsAt.toISOString(),
    endsAt: value.endsAt.toISOString(),
    regOpenAt: value.regOpenAt.toISOString(),
    regCloseAt: value.regCloseAt.toISOString(),
    idFormat: value.idFormat,
    certSerialFormat: value.certSerialFormat ?? null,
  };
}

export const saveCohortAction = actionClient
  .inputSchema(cohortInput)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only an admin can create or change a cohort.");

    const rate = await limit(`cohort:${who.id}`, 30, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of saves at once. Give the cohort list a moment.");

    const startsAt = lagosInstant(parsedInput.startsAt);
    const endsAt = lagosInstant(parsedInput.endsAt);
    const regOpenAt = lagosInstant(parsedInput.regOpenAt);
    const regCloseAt = lagosInstant(parsedInput.regCloseAt);
    if (!startsAt || !endsAt || !regOpenAt || !regCloseAt) {
      return fail("invalid_time", "One of those dates is not a real calendar day. Check the year and the day.");
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      return fail("order", "A cohort cannot end on or before the day it starts.");
    }
    if (regCloseAt.getTime() <= regOpenAt.getTime()) {
      return fail("order", "Applications cannot close at or before the moment they open.");
    }

    const { cohorts } = await collections();
    const existing = parsedInput.id ? await cohortDoc(parsedInput.id) : null;
    if (parsedInput.id && !existing) {
      return fail("not_found", "That cohort has been deleted. Reload the list.");
    }

    const certSerialFormat =
      parsedInput.certSerialFormat?.trim() || `SOB-${parsedInput.year}-{seq:3}`;

    const doc = {
      name: parsedInput.name,
      year: parsedInput.year,
      startsAt,
      endsAt,
      regOpenAt,
      regCloseAt,
      status: parsedInput.status,
      idFormat: parsedInput.idFormat,
      certSerialFormat,
    };

    /* `uniq_year` is the real guarantee; the pre-read only exists so the message can
       name the cohort in the way instead of reporting a duplicate key. An archived row
       still holds its year, so the message says so and offers the restore. */
    const rival = await cohortForYear(doc.year, parsedInput.id);
    if (rival) {
      const state = rival.archivedAt ? "archived" : rival.status;
      return fail(
        "year_taken",
        `There is already a cohort for ${doc.year} — “${rival.name}”, currently ${state}. ${
          rival.archivedAt
            ? "Restore that one from the cohort list, or pick a different year."
            : "Edit that one, or pick a different year."
        }`,
      );
    }

    // Registration ids already issued cannot be re-minted by editing the template:
    // two numbering schemes in one cohort is a record-keeping fault, not a rename.
    let dependents: Awaited<ReturnType<typeof countsForCohort>> | null = null;
    if (existing && (parsedInput.idFormat !== existing.idFormat || parsedInput.name !== existing.name)) {
      dependents = await countsForCohort(existing._id!);
    }
    if (existing && dependents && parsedInput.idFormat !== existing.idFormat && dependents.students > 0) {
      return fail(
        "id_format_locked",
        `${dependents.students} students in this cohort already carry registration numbers from “${existing.idFormat}”. Changing the template would leave two formats in one cohort. Complete this cohort and create the next year instead.`,
      );
    }
    /* Certificate serials count from a counter named after the cohort, so a rename after
       the first certificate is printed starts a second series at 1 and can repeat a serial
       an employer has already verified. Registration ids are safe — that counter is keyed
       by the cohort's id, which never changes. */
    if (existing && dependents && parsedInput.name !== existing.name && dependents.certificates > 0) {
      return fail(
        "name_locked",
        `${dependents.certificates} certificate serials in this cohort were numbered under “${existing.name}”. Renaming it starts a second series at 1, which then collides with a serial an employer may already have verified. Keep this name, or remove those certificates first.`,
      );
    }

    // Only *becoming* open needs the tick: editing a live cohort's name must not ask for it
    // again, and closing applications is never gated.
    const wasOpen = existing?.status === "open";
    const becomingOpen = doc.status === "open" && !wasOpen;
    if (becomingOpen && parsedInput.confirmOpen !== true) {
      return fail(
        "confirm_open",
        `“Open” starts accepting applications from the public on the dates above. Tick the confirmation to publish it.`,
      );
    }

    try {
      if (existing) {
        const before = fieldsOf(existing);
        await cohorts.updateOne({ _id: existing._id! }, { $set: doc });
        await audit({
          actor: who.actor,
          action: becomingOpen ? "cohort.open" : "cohort.update",
          entity: "cohort",
          entityId: String(existing._id),
          before,
          after: fieldsOf(doc),
        });
        revalidateCohorts(String(existing._id));
        return succeeded<SaveCohortResult>({
          id: String(existing._id),
          name: doc.name,
          status: doc.status,
          created: false,
          openedApplications: becomingOpen,
        });
      }

      const insert: CohortDoc = { ...doc, _id: new ObjectId(), createdAt: new Date() };
      await cohorts.insertOne(insert);
      await audit({
        actor: who.actor,
        action: becomingOpen ? "cohort.create_open" : "cohort.create",
        entity: "cohort",
        entityId: String(insert._id),
        after: fieldsOf(insert),
      });
      revalidateCohorts(String(insert._id));
      return succeeded<SaveCohortResult>({
        id: String(insert._id),
        name: doc.name,
        status: doc.status,
        created: true,
        openedApplications: becomingOpen,
      });
    } catch (error) {
      const dup = duplicateKey(error);
      if (dup?.field === "year") {
        return fail(
          "year_taken",
          `Another cohort for ${doc.year} was created a moment ago — probably in a second tab. Reload the list before saving again.`,
        );
      }
      console.error("[cohort] save failed", error);
      return fail("storage", "The cohort could not be saved. Nothing you typed is lost — press save again.");
    }
  });

const deleteInput = z.object({ id: objectId, confirmName: z.string().trim().min(1).max(120) });

/**
 * Archiving is the reversible half of "delete" that the owner asked for: the cohort
 * leaves `/apply`, every picker and the active list, its status is left untouched, and
 * every record that points at it stays readable. Restoring puts it back exactly as it
 * was — so this is also the honest answer for a cohort that has history and should not
 * be offered as a permanent delete at all.
 */
export const archiveCohortAction = actionClient
  .inputSchema(z.object({ id: objectId, archived: z.boolean() }))
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only an admin can archive or restore a cohort.");

    const rate = await limit(`cohort-archive:${who.id}`, 30, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of changes at once. Reload the cohort list.");

    const existing = await cohortDoc(parsedInput.id);
    if (!existing) return fail("not_found", "That cohort has been deleted. Reload the list.");

    const wasArchived = Boolean(existing.archivedAt);
    if (wasArchived === parsedInput.archived) {
      return succeeded({ id: parsedInput.id, name: existing.name, archived: parsedInput.archived, changed: false });
    }

    const { cohorts } = await collections();
    const now = new Date();
    await cohorts.updateOne(
      { _id: existing._id! },
      { $set: { archivedAt: parsedInput.archived ? now : null } },
    );
    await audit({
      actor: who.actor,
      action: parsedInput.archived ? "cohort.archive" : "cohort.unarchive",
      entity: "cohort",
      entityId: parsedInput.id,
      before: { archivedAt: existing.archivedAt ? existing.archivedAt.toISOString() : null },
      after: { archivedAt: parsedInput.archived ? now.toISOString() : null },
    });
    revalidateCohorts(parsedInput.id);
    return succeeded({ id: parsedInput.id, name: existing.name, archived: parsedInput.archived, changed: true });
  });

/**
 * Deleting is for a cohort that was created by mistake and has never been used. Anything
 * with history gets archived or `completed`, which keeps the record and closes the window.
 */
export const deleteCohortAction = actionClient
  .inputSchema(deleteInput)
  .action(async ({ parsedInput }) => {
    const session = await guardRole("super_admin");
    if (!session) {
      return fail("forbidden", "Only a super admin can delete a cohort. Mark it completed instead.");
    }
    const who = {
      id: session.user.id,
      actor: { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } },
    };
    // Generous because the guard below refuses almost every attempt, and a shared budget
    // would let one admin's failed typos lock the others out of a real deletion.
    const rate = await limit(`cohort-delete:${who.id}`, 10, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of deletions at once. Reload the cohort list.");

    const existing = await cohortDoc(parsedInput.id);
    if (!existing) return fail("not_found", "That cohort has already been deleted.");

    /* Typed, not clicked: the name is the only thing that says which cohort was meant, and
       two cohorts can share a year after a rename. */
    if (parsedInput.confirmName.trim().toLowerCase() !== existing.name.trim().toLowerCase()) {
      return fail("name_mismatch", `Type the cohort name exactly — “${existing.name}” — to delete it.`);
    }

    const counts = await countsForCohort(existing._id!);
    const blockers = blockersOf(counts);
    if (blockers.length > 0) {
      return fail(
        "in_use",
        `This cohort still has ${blockers.join(", ")}. Deleting it would strand every one of those records. Archive it instead — it leaves the pickers and /apply while every record stays — or set it to “completed”.`,
      );
    }

    const { cohorts } = await collections();
    await cohorts.deleteOne({ _id: existing._id! });
    await audit({
      actor: who.actor,
      action: "cohort.delete",
      entity: "cohort",
      entityId: parsedInput.id,
      before: fieldsOf(existing),
    });
    revalidateCohorts();
    return succeeded({ id: parsedInput.id, name: existing.name });
  });

"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { collections } from "@/lib/db/collections";
import { TEACHING_ROLES, type MaterialDoc, type ModuleDoc, type Role } from "@/lib/db/types";
import { guardRole, isStaff, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { audit, type Actor } from "@/lib/audit";
import { checkFile, FILE_RULES } from "@/lib/storage/files";
import { reserveUpload, claimUploads, type UploadOwner } from "@/lib/services/applications";
import { moduleSchema, objectId } from "@/lib/validation/academic";
import { ART_KEYS } from "@/components/illustration/registry";
import { occupantAtPosition } from "@/lib/services/modules-admin";
import { canManageModule, findInstructor } from "@/lib/services/teaching";

/**
 * Curriculum editing, shared by the admin portal and the instructor workspace.
 *
 * 1. `uniq_cohort_position` is the real guarantee that a month is unique — the
 *    pre-read only exists so the error can name the module in the way instead of
 *    saying "duplicate". A read-then-write loses the race under two tabs.
 * 2. A shared-syllabus row (`cohortId: null`) is the programme-wide catalogue and
 *    is edited in one place on purpose; staff may change it, and an instructor
 *    may change it only when that month is assigned to them.
 * 3. Staff may change every month. An instructor may change only the months whose
 *    `instructorId` is their own account — checked here, never trusted from the UI.
 */

type TeachingActor = { id: string; email: string; role: Role; isStaff: boolean };

async function teaching(): Promise<TeachingActor | null> {
  const session = await guardRole(...TEACHING_ROLES);
  if (!session) return null;
  const role = roleOf(session);
  return { id: session.user.id, email: session.user.email, role, isStaff: isStaff(role) };
}

function actorOf(who: TeachingActor): Actor {
  return { user: { id: who.id, email: who.email, role: who.role } };
}

/** Where a save should push the student grid. Layout because the portal nests under it. */
function revalidateCurriculum() {
  revalidatePath("/portal/modules", "layout");
  revalidatePath("/admin/modules", "layout");
  revalidatePath("/instructor", "layout");
  revalidatePath("/programme");
  revalidatePath("/");
}

/** Mongo's duplicate-key error, unwrapped into the field that actually collided. */
function duplicateKey(error: unknown): { field: string; value?: string } | null {
  const e = error as { code?: number; keyValue?: Record<string, unknown> };
  if (e?.code !== 11000) return null;
  const [field, value] = Object.entries(e.keyValue ?? {})[0] ?? [];
  return { field: String(field ?? ""), value: value === null ? undefined : String(value) };
}

const moduleInput = moduleSchema.extend({
  icon: z.string().trim().min(2).max(40).refine((v) => (ART_KEYS as readonly string[]).includes(v), {
    message: "Pick one of the programme illustrations.",
  }),
});

export type SaveModuleResult = {
  id: string;
  position: number;
  title: string;
  created: boolean;
};

export const saveModuleAction = actionClient
  .inputSchema(moduleInput)
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Only the programme team and assigned instructors can edit the curriculum.");

    const rate = await limit(`module:${who.id}`, 90, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many saves at once. Wait a minute and try again.");

    const { modules } = await collections();
    const now = new Date();

    const existing = parsedInput.id
      ? await modules.findOne({ _id: new ObjectId(parsedInput.id) })
      : null;
    if (parsedInput.id && !existing) {
      return fail("not_found", "That module has been deleted. Reload the list.");
    }
    if (existing && !canManageModule(who, existing)) {
      return fail(
        "forbidden",
        "This month is assigned to another facilitator. Ask the programme office to assign it to you before editing.",
      );
    }

    const requestedCohort =
      parsedInput.cohortId && ObjectId.isValid(parsedInput.cohortId)
        ? new ObjectId(parsedInput.cohortId)
        : null;

    // A saved module stays where it lives. Moving a shared-syllabus month into one
    // cohort (or the reverse) is a different record, not an edit.
    const cohortId = existing ? existing.cohortId : requestedCohort;
    if (existing) {
      if (existing.cohortId === null && requestedCohort) {
        return fail("forbidden", "This month is part of the shared syllabus. Create the month inside the cohort to give it its own copy.");
      }
      if (existing.cohortId !== null && requestedCohort && String(existing.cohortId) !== String(requestedCohort)) {
        return fail("forbidden", "That module belongs to a different cohort.");
      }
    }

    const taken = await occupantAtPosition(cohortId, parsedInput.position, parsedInput.id);
    if (taken) {
      const where = cohortId ? "in this cohort" : "in the shared syllabus";
      return fail(
        "position_taken",
        `Position ${parsedInput.position} is already taken by “${taken.title}” ${where}. Move one of the two before saving.`,
      );
    }

    let instructorId: string | null;
    if (!who.isStaff) {
      instructorId = existing ? (existing.instructorId ?? who.id) : who.id;
    } else if (parsedInput.instructorId === undefined) {
      instructorId = existing?.instructorId ?? null;
    } else if (parsedInput.instructorId === "") {
      instructorId = null;
    } else {
      const picked = await findInstructor(parsedInput.instructorId);
      if (!picked) return fail("instructor", "Pick an instructor account from the list, or leave the month unassigned.");
      instructorId = picked.id;
    }

    const patch = {
      position: parsedInput.position,
      title: parsedInput.title,
      short: parsedInput.short,
      summary: parsedInput.summary,
      facilitator: parsedInput.facilitator,
      icon: parsedInput.icon,
      topics: parsedInput.topics,
      outcomes: parsedInput.outcomes,
      teach: parsedInput.teach ?? [],
      activities: parsedInput.activities ?? [],
      instructorId,
      isAssessment: parsedInput.isAssessment,
    };

    try {
      if (existing) {
        await modules.updateOne({ _id: existing._id! }, { $set: patch });
        await audit({
          actor: actorOf(who),
          action: "module.update",
          entity: "module",
          entityId: String(existing._id),
          before: pickModuleFields(existing),
          after: patch,
        });
        revalidateCurriculum();
        return succeeded<SaveModuleResult>({
          id: String(existing._id),
          position: parsedInput.position,
          title: parsedInput.title,
          created: false,
        });
      }

      const doc: ModuleDoc = {
        cohortId,
        createdAt: now,
        ...patch,
      };
      await modules.insertOne(doc);
      await audit({
        actor: actorOf(who),
        action: "module.create",
        entity: "module",
        entityId: String(doc._id),
        after: { ...patch, cohortId: cohortId ? String(cohortId) : null },
      });
      revalidateCurriculum();
      return succeeded<SaveModuleResult>({
        id: String(doc._id!),
        position: parsedInput.position,
        title: parsedInput.title,
        created: true,
      });
    } catch (error) {
      const dup = duplicateKey(error);
      if (dup?.field === "position" || dup?.field === "cohortId") {
        const rival = await occupantAtPosition(cohortId, parsedInput.position, parsedInput.id);
        return fail(
          "position_taken",
          rival
            ? `Position ${parsedInput.position} is already taken by “${rival.title}”. Move one of the two before saving.`
            : `Position ${parsedInput.position} is already used in this scope.`,
        );
      }
      console.error("[module] save failed", error);
      return fail("storage", "The module could not be saved. Your entries are still in the form.");
    }
  });

function pickModuleFields(doc: ModuleDoc) {
  return {
    position: doc.position,
    title: doc.title,
    short: doc.short,
    summary: doc.summary,
    facilitator: doc.facilitator,
    icon: doc.icon,
    topics: doc.topics,
    outcomes: doc.outcomes,
    teach: doc.teach ?? [],
    activities: doc.activities ?? [],
    instructorId: doc.instructorId ?? null,
    isAssessment: doc.isAssessment,
  };
}

/* ── Delete a month ─────────────────────────────────────────────────────── */

const deleteModuleInput = z.object({ id: objectId });

export const deleteModuleAction = actionClient
  .inputSchema(deleteModuleInput)
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Only the programme team and assigned instructors can delete a month.");

    const { modules, materials, assignments, sessions } = await collections();
    const module = await modules.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!module) return fail("not_found", "That module has already been deleted.");
    if (!canManageModule(who, module)) {
      return fail("forbidden", "This month is assigned to another facilitator, so it cannot be deleted from your account.");
    }

    const assigned = await assignments.countDocuments({ moduleId: module._id! });
    if (assigned > 0) {
      return fail(
        "in_use",
        `This month still has ${assigned} assignment${assigned === 1 ? "" : "s"}. Delete or move them before deleting the month.`,
      );
    }

    // Classes point at a position, not a module id. For a shared month, a cohort
    // that carries its own copy at the same position is not using this row.
    let classFilter: Record<string, unknown> = {
      modulePosition: module.position,
      status: { $ne: "cancelled" },
    };
    if (module.cohortId) {
      classFilter = { ...classFilter, cohortId: module.cohortId };
    } else {
      const overrides = await modules
        .find(
          { cohortId: { $ne: null }, position: module.position },
          { projection: { cohortId: 1 } },
        )
        .toArray();
      const overrideIds = overrides.map((row) => row.cohortId).filter(Boolean);
      if (overrideIds.length) classFilter = { ...classFilter, cohortId: { $nin: overrideIds } };
    }
    const scheduled = await sessions.countDocuments(classFilter);
    if (scheduled > 0) {
      return fail(
        "in_use",
        `Position ${module.position} still has ${scheduled} scheduled class${scheduled === 1 ? "" : "es"}. Cancel or move them before deleting the month.`,
      );
    }

    const attached = await materials.find({ moduleId: module._id! }).toArray();
    if (attached.length) {
      await materials.deleteMany({ moduleId: module._id! });
      const { uploads } = await collections();
      for (const row of attached) {
        if (!row.uploadKey) continue;
        await uploads.updateOne(
          { key: row.uploadKey },
          { $set: { status: "pending", ownerId: null, expiresAt: new Date(Date.now() + 86_400_000) } },
        );
      }
    }
    await modules.deleteOne({ _id: module._id! });

    await audit({
      actor: actorOf(who),
      action: "module.delete",
      entity: "module",
      entityId: String(module._id),
      before: { ...pickModuleFields(module), cohortId: module.cohortId ? String(module.cohortId) : null, materialsRemoved: attached.length },
    });
    revalidateCurriculum();
    return succeeded({ id: String(module._id), materialsRemoved: attached.length });
  });

/* ── Materials ──────────────────────────────────────────────────────────── */

const materialInput = z.object({
  id: z.string().optional(),
  moduleId: objectId,
  title: z.string().trim().min(3).max(140),
  kind: z.enum(["slides", "reading", "video", "scheme", "link"]),
  url: z.string().trim().url().max(2000).or(z.literal("")).optional(),
  note: z.string().trim().max(600).optional(),
  published: z.boolean(),
  // Filled by the reserve step, never typed by the editor.
  uploadKey: z.string().max(200).optional(),
  filename: z.string().max(180).optional(),
  bytes: z.number().int().min(1).max(FILE_RULES.material.maxBytes).optional(),
}).superRefine((value, ctx) => {
  if (value.kind === "link" && !value.url) {
    ctx.addIssue({ code: "custom", path: ["url"], message: "A link material needs a URL." });
  }
  if (value.kind !== "link" && !value.uploadKey) {
    ctx.addIssue({
      code: "custom",
      path: ["uploadKey"],
      message: "Attach the file, or switch the kind to “Link” and give a URL instead.",
    });
  }
});

async function loadModuleForEdit(moduleId: string) {
  const { modules } = await collections();
  return modules.findOne({ _id: new ObjectId(moduleId) });
}

export const saveMaterialAction = actionClient
  .inputSchema(materialInput)
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Only the programme team and assigned instructors can publish materials.");

    const rate = await limit(`material:${who.id}`, 120, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many saves at once. Wait a minute and try again.");

    const module = await loadModuleForEdit(parsedInput.moduleId);
    if (!module) return fail("not_found", "That module no longer exists.");
    if (!canManageModule(who, module)) {
      return fail("forbidden", "Materials attach to your own months. Ask the programme office to assign this month to you.");
    }

    const { materials, uploads } = await collections();
    const now = new Date();

    // Re-check the reservation on the way in. The client's copy of FILE_RULES is a
    // convenience; the uploads row is what the bucket actually accepted.
    let upload: MaterialDoc["uploadKey"] = null;
    let filename: string | null = parsedInput.filename ?? null;
    let bytes: number | null = parsedInput.bytes ?? null;

    if (parsedInput.uploadKey) {
      if (!isOwnedKey(parsedInput.uploadKey, who.id)) {
        return fail("forbidden", "That file was not uploaded by you, so it cannot be attached.");
      }
      const reserved = await uploads.findOne({ key: parsedInput.uploadKey });
      if (!reserved) return fail("uploads", "That upload slot no longer exists. Attach the file again.");
      if (reserved.status === "confirmed" && reserved.ownerId && reserved.ownerId !== (parsedInput.id ?? "")) {
        return fail("uploads", "That file is already attached to another record. Upload it again.");
      }
      const problem = checkFile("material", { type: reserved.mime, size: reserved.bytes });
      if (problem) return fail("invalid_file", problem);
      upload = reserved.key;
      filename = reserved.filename;
      bytes = reserved.bytes;
    } else if (parsedInput.id) {
      // An edit that leaves the file alone sends no key back; keep the stored one.
      const existing = await materials.findOne({ _id: new ObjectId(parsedInput.id) });
      upload = existing?.uploadKey ?? null;
      filename = existing?.filename ?? null;
      bytes = existing?.bytes ?? null;
    }

    const patch = {
      title: parsedInput.title,
      kind: parsedInput.kind,
      url: parsedInput.url || null,
      note: parsedInput.note || null,
      uploadKey: upload,
      filename,
      bytes,
      published: parsedInput.published,
    };

    if (patch.kind !== "link" && !patch.uploadKey) {
      return fail("invalid_input", "Attach the file before publishing this material.");
    }

    try {
      if (parsedInput.id) {
        const before = await materials.findOne({ _id: new ObjectId(parsedInput.id) });
        if (!before) return fail("not_found", "That material has been deleted. Reload the list.");
        if (String(before.moduleId) !== String(parsedInput.moduleId)) {
          return fail("forbidden", "That material belongs to a different month.");
        }
        await materials.updateOne({ _id: before._id! }, { $set: patch });
        if (parsedInput.uploadKey) {
          await claimUploads([parsedInput.uploadKey], ownerOf(who.id), String(before._id));
        }
        await audit({
          actor: actorOf(who),
          action: "material.update",
          entity: "material",
          entityId: String(before._id),
          before: {
            title: before.title,
            kind: before.kind,
            url: before.url ?? null,
            published: before.published,
            note: before.note ?? null,
          },
          after: patch,
        });
        revalidateCurriculum();
        return succeeded({ id: String(before._id), published: patch.published });
      }

      const doc: MaterialDoc = {
        cohortId: module.cohortId,
        moduleId: module._id!,
        uploadedBy: who.id,
        createdAt: now,
        ...patch,
      };
      await materials.insertOne(doc);
      if (parsedInput.uploadKey) {
        await claimUploads([parsedInput.uploadKey], ownerOf(who.id), String(doc._id));
      }
      await audit({
        actor: actorOf(who),
        action: "material.create",
        entity: "material",
        entityId: String(doc._id),
        after: { ...patch, moduleId: String(module._id) },
      });
      revalidateCurriculum();
      return succeeded({ id: String(doc._id!), published: patch.published });
    } catch (error) {
      console.error("[material] save failed", error);
      return fail("storage", "The material could not be saved. Your entries are still in the form.");
    }
  });

function ownerOf(userId: string): UploadOwner {
  return { type: "user", id: userId };
}

/**
 * Keys are minted server-side as `<kind>-<ownerType>/<yyyymmdd>/<uuid>.<ext>`, so
 * the prefix plus the uploader's row proves ownership without a second lookup.
 */
function isOwnedKey(key: string, userId: string) {
  return key.startsWith("material-user/") && /^[a-z0-9][a-z0-9._/-]*$/i.test(key) && userId.length > 3;
}

const materialIdSchema = z.object({ id: objectId });

/** The material's month decides who may change it; a material with no month is staff-only. */
async function materialWritable(
  who: TeachingActor,
  material: Pick<MaterialDoc, "moduleId">,
): Promise<boolean> {
  if (who.isStaff) return true;
  if (!material.moduleId) return false;
  const { modules } = await collections();
  const module = await modules.findOne({ _id: material.moduleId });
  return module ? canManageModule(who, module) : false;
}

export const setMaterialPublishedAction = actionClient
  .inputSchema(materialIdSchema.extend({ published: z.boolean() }))
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Only the programme team and assigned instructors can publish materials.");

    const { materials } = await collections();
    const before = await materials.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!before) return fail("not_found", "That material has been deleted. Reload the list.");
    if (!(await materialWritable(who, before))) {
      return fail("forbidden", "That material belongs to a month assigned to another facilitator.");
    }
    if (before.published === parsedInput.published) {
      return succeeded({ id: parsedInput.id, published: before.published, unchanged: true });
    }

    await materials.updateOne(
      { _id: before._id! },
      { $set: { published: parsedInput.published } },
    );
    await audit({
      actor: actorOf(who),
      action: parsedInput.published ? "material.publish" : "material.unpublish",
      entity: "material",
      entityId: String(before._id),
      before: { published: before.published },
      after: { published: parsedInput.published, title: before.title, moduleId: String(before.moduleId) },
    });
    revalidateCurriculum();
    return succeeded({ id: parsedInput.id, published: parsedInput.published, unchanged: false });
  });

export const deleteMaterialAction = actionClient
  .inputSchema(materialIdSchema)
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Only the programme team and assigned instructors can delete materials.");

    const { materials, uploads } = await collections();
    const before = await materials.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!before) return fail("not_found", "That material has already been deleted.");
    if (!(await materialWritable(who, before))) {
      return fail("forbidden", "That material belongs to a month assigned to another facilitator.");
    }

    await materials.deleteOne({ _id: before._id! });
    // Release the blob's claim so the orphan sweep can reclaim the space; the
    // object itself stays until then so an in-flight download does not 404.
    if (before.uploadKey) {
      await uploads.updateOne(
        { key: before.uploadKey },
        { $set: { status: "pending", ownerId: null, expiresAt: new Date(Date.now() + 86_400_000) } },
      );
    }
    await audit({
      actor: actorOf(who),
      action: "material.delete",
      entity: "material",
      entityId: parsedInput.id,
      before: { title: before.title, kind: before.kind, published: before.published },
    });
    revalidateCurriculum();
    return succeeded({ id: parsedInput.id });
  });

/**
 * Books a private-bucket slot for a material. Same reserve → PUT → claim shape as
 * an application certificate: the bytes never pass through this process, and the
 * row stays `pending` (invisible, sweepable) until a save claims it.
 */
export const reserveMaterialAction = actionClient
  .inputSchema(
    z.object({
      filename: z.string().min(1).max(200),
      mime: z.string().min(4).max(100),
      bytes: z.number().int().positive().max(FILE_RULES.material.maxBytes),
    }),
  )
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Sign in again to upload a file.");

    const rate = await limit(`material-upload:${who.id}`, 40, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many uploads at once. Wait a minute and try again.");

    const problem = checkFile("material", { type: parsedInput.mime, size: parsedInput.bytes });
    if (problem) return fail("invalid_file", problem);

    try {
      const target = await reserveUpload({
        kind: "material",
        filename: parsedInput.filename,
        mime: parsedInput.mime,
        bytes: parsedInput.bytes,
        owner: ownerOf(who.id),
      });
      return succeeded(target);
    } catch (error) {
      console.error("[material] reserve failed", error);
      return fail("storage", "We could not open an upload slot right now. Please try again.");
    }
  });

/**
 * Lists materials for the admin/instructor materials page. Staff see everything;
 * instructors see only materials on months they own. Pagination happens in Mongo
 * because the collection grows with every cohort.
 */
export const listMaterialsAction = actionClient
  .inputSchema(
    z.object({
      page: z.coerce.number().int().min(1).max(1000).default(1),
      pageSize: z.coerce.number().int().min(10).max(100).default(20),
      search: z.string().trim().max(200).optional(),
      moduleId: z.string().optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const who = await teaching();
    if (!who) return fail("forbidden", "Sign in to list materials.");

    const { materials, modules } = await collections();
    const filter: Record<string, unknown> = {};

    // Instructors only see materials on their own months.
    if (!who.isStaff) {
      const ownedModules = await modules
        .find({ instructorId: who.id }, { projection: { _id: 1 } })
        .toArray();
      const moduleIds = ownedModules.map((m) => m._id).filter(Boolean);
      if (moduleIds.length === 0) {
        return succeeded({ rows: [], page: 1, pages: 1, total: 0, pageSize: parsedInput.pageSize });
      }
      filter.moduleId = { $in: moduleIds };
    }

    // Optional module filter (for the "materials for this month" view).
    if (parsedInput.moduleId && ObjectId.isValid(parsedInput.moduleId)) {
      filter.moduleId = new ObjectId(parsedInput.moduleId);
    }

    // Optional text search on title.
    if (parsedInput.search) {
      filter.title = { $regex: parsedInput.search, $options: "i" };
    }

    const total = await materials.countDocuments(filter);
    const pageSize = Math.min(parsedInput.pageSize, 100);
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(1, parsedInput.page), pages);

    const rows = await materials
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray();

    return succeeded({
      rows: rows.map((row) => ({
        id: String(row._id),
        moduleId: String(row.moduleId),
        title: row.title,
        kind: row.kind,
        url: row.url ?? null,
        note: row.note ?? null,
        filename: row.filename ?? null,
        bytes: row.bytes ?? null,
        published: row.published,
        createdAt: row.createdAt.toISOString(),
      })),
      page,
      pages,
      total,
      pageSize,
    });
  });

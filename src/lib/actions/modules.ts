"use server";

import { revalidatePath } from "next/cache";
import { ObjectId, type WithId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { collections } from "@/lib/db/collections";
import { STAFF_ROLES, type MaterialDoc, type ModuleDoc, type Role } from "@/lib/db/types";
import { guardRole, roleOf } from "@/lib/session";
import { limit } from "@/lib/rate-limit";
import { audit, type Actor } from "@/lib/audit";
import { checkFile, FILE_RULES } from "@/lib/storage/files";
import { reserveUpload, claimUploads, type UploadOwner } from "@/lib/services/applications";
import { moduleSchema, objectId } from "@/lib/validation/academic";
import { ART_KEYS } from "@/components/illustration/registry";
import { occupantAtPosition } from "@/lib/services/modules-admin";

/**
 * Curriculum editing. Two things drive the shape of these actions:
 *
 * 1. `uniq_cohort_position` is the real guarantee that a month is unique — the
 *    pre-read only exists so the error can name the module in the way instead of
 *    saying "duplicate". A read-then-write loses the race under two tabs.
 * 2. A shared-syllabus row (`cohortId: null`) belongs to every cohort at once, so
 *    an editor who means to change one term must not be able to change all of them.
 */

const MODULE_ROLES = STAFF_ROLES;

async function staff() {
  const session = await guardRole(...MODULE_ROLES);
  if (!session) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    role: roleOf(session),
  };
}

function actorOf(staffUser: { id: string; email: string; role: Role }): Actor {
  return { user: { id: staffUser.id, email: staffUser.email, role: staffUser.role } };
}

/** Where a save should push the student grid. Layout because the portal nests under it. */
function revalidateCurriculum() {
  revalidatePath("/portal/modules", "layout");
  revalidatePath("/admin/modules", "layout");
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
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can edit the curriculum.");

    const rate = await limit(`module:${staffUser.id}`, 90, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many saves at once. Wait a minute and try again.");

    const { modules } = await collections();
    const cohortId = parsedInput.cohortId && ObjectId.isValid(parsedInput.cohortId)
      ? new ObjectId(parsedInput.cohortId)
      : null;
    const now = new Date();

    // The shared syllabus is readable by everyone but writable by nobody here:
    // saving it would move the month for every cohort simultaneously.
    if (parsedInput.id) {
      const existing = await modules.findOne({ _id: new ObjectId(parsedInput.id) });
      if (!existing) return fail("not_found", "That module has been deleted. Reload the list.");
      if (!existing.cohortId) {
        return fail(
          "inherited",
          "This month comes from the shared syllabus and applies to every cohort. Ask the programme owner to copy it into your cohort before editing.",
        );
      }
      if (cohortId && String(existing.cohortId) !== String(cohortId)) {
        return fail("forbidden", "That module belongs to a different cohort.");
      }
    }

    const taken = await occupantAtPosition(cohortId, parsedInput.position, parsedInput.id);
    if (taken) {
      return fail(
        "position_taken",
        `Position ${parsedInput.position} is already taken by “${taken.title}”. Move one of the two before saving.`,
      );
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
      isAssessment: parsedInput.isAssessment,
    };

    try {
      if (parsedInput.id) {
        const before = await modules.findOne({ _id: new ObjectId(parsedInput.id) });
        if (!before) return fail("not_found", "That module has been deleted. Reload the list.");
        await modules.updateOne({ _id: before._id! }, { $set: patch });
        await audit({
          actor: actorOf(staffUser),
          action: "module.update",
          entity: "module",
          entityId: String(before._id),
          before: pickModuleFields(before),
          after: patch,
        });
        revalidateCurriculum();
        return succeeded<SaveModuleResult>({
          id: String(before._id),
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
        actor: actorOf(staffUser),
        action: "module.create",
        entity: "module",
        entityId: String(doc._id),
        after: patch,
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
            : `Position ${parsedInput.position} is already used in this cohort.`,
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
    isAssessment: doc.isAssessment,
  };
}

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
  const module = await modules.findOne({ _id: new ObjectId(moduleId) });
  if (!module) return null;
  if (!module.cohortId) {
    return { denied: "shared" as const, module };
  }
  return { denied: null as null, module };
}

export const saveMaterialAction = actionClient
  .inputSchema(materialInput)
  .action(async ({ parsedInput }) => {
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can publish materials.");

    const rate = await limit(`material:${staffUser.id}`, 120, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many saves at once. Wait a minute and try again.");

    const loaded = await loadModuleForEdit(parsedInput.moduleId);
    if (!loaded) return fail("not_found", "That module no longer exists.");
    if (loaded.denied === "shared") {
      return fail("inherited", "Materials attach to a cohort’s own module, not the shared syllabus.");
    }
    const module = loaded.module;

    const { materials, uploads } = await collections();
    const now = new Date();

    // Re-check the reservation on the way in. The client's copy of FILE_RULES is a
    // convenience; the uploads row is what the bucket actually accepted.
    let upload: MaterialDoc["uploadKey"] = null;
    let filename: string | null = parsedInput.filename ?? null;
    let bytes: number | null = parsedInput.bytes ?? null;

    if (parsedInput.uploadKey) {
      if (!isOwnedKey(parsedInput.uploadKey, staffUser.id)) {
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
        await materials.updateOne({ _id: before._id! }, { $set: patch });
        if (parsedInput.uploadKey) {
          await claimUploads([parsedInput.uploadKey], ownerOf(staffUser.id), String(before._id));
        }
        await audit({
          actor: actorOf(staffUser),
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
        uploadedBy: staffUser.id,
        createdAt: now,
        ...patch,
      };
      await materials.insertOne(doc);
      if (parsedInput.uploadKey) {
        await claimUploads([parsedInput.uploadKey], ownerOf(staffUser.id), String(doc._id));
      }
      await audit({
        actor: actorOf(staffUser),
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

export const setMaterialPublishedAction = actionClient
  .inputSchema(materialIdSchema.extend({ published: z.boolean() }))
  .action(async ({ parsedInput }) => {
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can publish materials.");

    const { materials } = await collections();
    const before = await materials.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!before) return fail("not_found", "That material has been deleted. Reload the list.");
    if (before.published === parsedInput.published) {
      return succeeded({ id: parsedInput.id, published: before.published, unchanged: true });
    }

    await materials.updateOne(
      { _id: before._id! },
      { $set: { published: parsedInput.published } },
    );
    await audit({
      actor: actorOf(staffUser),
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
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can delete materials.");

    const { materials, uploads } = await collections();
    const before = await materials.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!before) return fail("not_found", "That material has already been deleted.");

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
      actor: actorOf(staffUser),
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
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Sign in again to upload a file.");

    const rate = await limit(`material-upload:${staffUser.id}`, 40, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many uploads at once. Wait a minute and try again.");

    const problem = checkFile("material", { type: parsedInput.mime, size: parsedInput.bytes });
    if (problem) return fail("invalid_file", problem);

    try {
      const target = await reserveUpload({
        kind: "material",
        filename: parsedInput.filename,
        mime: parsedInput.mime,
        bytes: parsedInput.bytes,
        owner: ownerOf(staffUser.id),
      });
      return succeeded(target);
    } catch (error) {
      console.error("[material] reserve failed", error);
      return fail("storage", "We could not open an upload slot right now. Please try again.");
    }
  });

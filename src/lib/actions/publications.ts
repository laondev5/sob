"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { ObjectId, type WithId } from "mongodb";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { collections } from "@/lib/db/collections";
import { STAFF_ROLES, type PublicationDoc } from "@/lib/db/types";
import { guardRole, roleOf } from "@/lib/session";
import type { Role } from "@/lib/db/types";
import { limit } from "@/lib/rate-limit";
import { newKey, putObject, storageDriver } from "@/lib/storage";
import { checkFile } from "@/lib/storage/files";
import { publicationSchema, objectId } from "@/lib/validation/academic";
import { slugIsTaken, slugify } from "@/lib/services/modules-admin";

/**
 * The newsroom writes to one collection that three surfaces read: `/news`, the
 * article page and the landing strip. Every mutation here therefore revalidates
 * all of them, and every mutation is audited — a story that quietly changed after
 * it went live is exactly the kind of thing an audit log exists to answer.
 */

const MAX_COVER_BYTES = 4 * 1024 * 1024;
const COVER_MIMES = ["image/jpeg", "image/png", "image/webp"];

async function staff() {
  const session = await guardRole(...STAFF_ROLES);
  if (!session) return null;
  return { id: session.user.id, email: session.user.email, role: roleOf(session) };
}

function actorOf(staffUser: { id: string; email: string; role: Role }) {
  return { user: { id: staffUser.id, email: staffUser.email, role: staffUser.role } };
}

function revalidateNews() {
  revalidatePath("/news", "layout");
  revalidatePath("/admin/news", "layout");
  revalidatePath("/");
}

function duplicateKey(error: unknown): string | null {
  const e = error as { code?: number; keyValue?: Record<string, unknown> };
  return e?.code === 11000 ? String(Object.keys(e.keyValue ?? {})[0] ?? "") : null;
}

/* ── Body text ⇄ blocks ─────────────────────────────────────────────────── */

/**
 * The editor is one plain textarea, not a block builder. Two lightweight markers
 * survive a round-trip through it — `## ` for a heading and `> ` for a pull quote —
 * and everything else is a paragraph. That keeps the stored shape (`body:
 * PublicationBlock[]`, which the public article renders) untouched while giving an
 * office a tool they can actually use, and it means no HTML ever reaches the
 * browser: React escapes each block's text on render.
 */
function textToBlocks(text: string): PublicationDoc["body"] {
  const blocks: PublicationDoc["body"] = [];
  for (const chunk of text.split(/\n{2,}/)) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("## ")) {
      const value = trimmed.slice(3).trim();
      if (value) blocks.push({ type: "h2", text: value.slice(0, 200) });
      continue;
    }
    if (trimmed.startsWith("> ")) {
      const value = trimmed.slice(2).trim();
      if (value) blocks.push({ type: "quote", text: value.slice(0, 1200) });
      continue;
    }
    // One paragraph per line inside a chunk: an office pastes bullet lists as lines.
    for (const line of trimmed.split("\n")) {
      const value = line.trim().replace(/^[-*]\s+/, "");
      if (value) blocks.push({ type: "p", text: value.slice(0, 6000) });
    }
  }
  return blocks;
}

const saveInput = publicationSchema.omit({ blocks: true }).extend({
  // The editor is one textarea; `textToBlocks` turns it into the stored shape.
  blocks: z.string().max(400_000, "That story is too long for the editor.").transform((value) => textToBlocks(value)),
});

export type SavePublicationResult = {
  id: string;
  slug: string;
  status: PublicationDoc["status"];
  created: boolean;
};

export const savePublicationAction = actionClient
  .inputSchema(saveInput)
  .action(async ({ parsedInput }) => {
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can publish news.");

    const rate = await limit(`news:${staffUser.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many saves at once. Wait a minute and try again.");

    const { publications } = await collections();
    const slug = (parsedInput.slug || slugify(parsedInput.title)).toLowerCase();
    const now = new Date();

    if (!slug) return fail("invalid_input", "Give the story a title or a slug before saving.");

    if (await slugIsTaken(slug, parsedInput.id)) {
      return fail(
        "slug_taken",
        `The address /news/${slug} already belongs to another story. Edit the slug, or open that story and change it there.`,
      );
    }

    const patch = {
      slug,
      title: parsedInput.title,
      excerpt: parsedInput.excerpt,
      category: parsedInput.category,
      author: parsedInput.author,
      tags: parsedInput.tags,
      seoDescription: parsedInput.seoDescription,
      status: parsedInput.status,
      publishedAt: parsedInput.publishedAt,
      body: parsedInput.blocks,
      updatedAt: now,
    };

    try {
      if (parsedInput.id) {
        const before = await publications.findOne({ _id: new ObjectId(parsedInput.id) });
        if (!before) return fail("not_found", "That story has been deleted. Reload the list.");
        await publications.updateOne({ _id: before._id! }, { $set: patch });
        await audit({
          actor: actorOf(staffUser),
          action: "publication.update",
          entity: "publication",
          entityId: String(before._id),
          before: { title: before.title, slug: before.slug, status: before.status, publishedAt: before.publishedAt },
          after: { title: patch.title, slug: patch.slug, status: patch.status, publishedAt: patch.publishedAt },
        });
        revalidateNews();
        return succeeded<SavePublicationResult>({ id: String(before._id), slug, status: patch.status, created: false });
      }

      const doc: PublicationDoc = {
        coverImage: null,
        coverAlt: null,
        createdAt: now,
        ...patch,
      };
      await publications.insertOne(doc);
      await audit({
        actor: actorOf(staffUser),
        action: "publication.create",
        entity: "publication",
        entityId: String(doc._id),
        after: { title: patch.title, slug: patch.slug, status: patch.status },
      });
      revalidateNews();
      return succeeded<SavePublicationResult>({ id: String(doc._id!), slug, status: patch.status, created: true });
    } catch (error) {
      if (duplicateKey(error) === "slug") {
        return fail(
          "slug_taken",
          `The address /news/${slug} was taken while you were saving. Change the slug and try again.`,
        );
      }
      console.error("[news] save failed", error);
      return fail("storage", "The story could not be saved. Your text is still in the editor.");
    }
  });

/* ── Status changes ─────────────────────────────────────────────────────── */

const idInput = z.object({ id: objectId });

type FlipResult = { id: string; slug: string; status: PublicationDoc["status"]; publishedAt: string };

async function setStatus(id: string, status: PublicationDoc["status"], action: string) {
  const staffUser = await staff();
  if (!staffUser) return fail("forbidden", "Only the programme team can change a story’s status.");

  const { publications } = await collections();
  const before = await publications.findOne({ _id: new ObjectId(id) });
  if (!before) return fail("not_found", "That story has been deleted. Reload the list.");
  if (before.status === status) {
    return succeeded<FlipResult>({
      id,
      slug: before.slug,
      status: before.status,
      publishedAt: before.publishedAt.toISOString(),
    });
  }

  const publishedAt = status === "published" && before.publishedAt.getTime() > Date.now() + 60_000
    ? new Date()
    : before.publishedAt;

  await publications.updateOne(
    { _id: before._id! },
    { $set: { status, publishedAt, updatedAt: new Date() } },
  );
  await audit({
    actor: actorOf(staffUser),
    action,
    entity: "publication",
    entityId: String(before._id),
    before: { status: before.status, publishedAt: before.publishedAt },
    after: { status, publishedAt },
  });
  revalidateNews();
  return succeeded<FlipResult>({
    id,
    slug: before.slug,
    status,
    publishedAt: publishedAt.toISOString(),
  });
}

/** Publish now, whatever date the editor wrote. A future date becomes this moment. */
export const publishNowAction = actionClient
  .inputSchema(idInput)
  .action(async ({ parsedInput }) => setStatus(parsedInput.id, "published", "publication.publish"));

export const unpublishAction = actionClient
  .inputSchema(idInput)
  .action(async ({ parsedInput }) => setStatus(parsedInput.id, "draft", "publication.unpublish"));

export const deletePublicationAction = actionClient
  .inputSchema(idInput.extend({ confirm: z.literal(true) }))
  .action(async ({ parsedInput }) => {
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can delete a story.");

    const { publications } = await collections();
    const before = await publications.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!before) return fail("not_found", "That story has already been deleted.");

    await publications.deleteOne({ _id: before._id! });
    await audit({
      actor: actorOf(staffUser),
      action: "publication.delete",
      entity: "publication",
      entityId: parsedInput.id,
      before: { title: before.title, slug: before.slug, status: before.status },
    });
    revalidateNews();
    return succeeded({ id: parsedInput.id, slug: before.slug });
  });

/* ── Cover image ────────────────────────────────────────────────────────── */

const coverInput = z.object({
  dataUrl: z.string().min(24).max(MAX_COVER_BYTES * 1.5),
  filename: z.string().min(1).max(180),
  mime: z.string().min(4).max(100),
  bytes: z.number().int().positive().max(MAX_COVER_BYTES),
  id: objectId.optional(),
});

export type CoverResult = { url: string; key: string; alt: string; external: boolean };

/**
 * AGENTS.md puts news media on the public CDN rather than the private document
 * bucket, and `src/lib/storage/` only knows how to presign against the private
 * one — so there is no public helper to reuse and inventing one inside a shared
 * file is out of scope. This writes through the same driver with a `news/` key
 * prefix and returns a URL built from `R2_PUBLIC_URL`.
 *
 * Without `R2_PUBLIC_URL` set it hands back our own serving route, and without a
 * configured bucket the dev driver writes to `.storage/`, so the editor works on
 * a laptop. When the public bucket is wired up, add `R2_BUCKET_PUBLIC` to the
 * driver and this needs no change beyond the returned host.
 */
export const uploadCoverAction = actionClient
  .inputSchema(coverInput)
  .action(async ({ parsedInput }) => {
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Sign in again to upload a cover image.");

    const rate = await limit(`news-cover:${staffUser.id}`, 30, "10 m");
    if (!rate.ok) return fail("rate_limited", "Too many uploads at once. Wait a minute and try again.");

    const problem = checkFile("passport", { type: parsedInput.mime, size: parsedInput.bytes });
    if (problem) return fail("invalid_file", `Cover image: ${problem}`);
    if (!COVER_MIMES.includes(parsedInput.mime)) {
      return fail("invalid_file", "A cover image must be a JPEG, PNG or WebP.");
    }

    const base64 = parsedInput.dataUrl.slice(parsedInput.dataUrl.indexOf(",") + 1);
    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64, "base64");
    } catch {
      return fail("invalid_file", "That image could not be read. Choose the file again.");
    }
    if (buffer.byteLength < 12 || buffer.byteLength > MAX_COVER_BYTES) {
      return fail("invalid_file", `A cover image must be under ${Math.round(MAX_COVER_BYTES / 1024 / 1024)} MB.`);
    }
    const signature = [buffer[0], buffer[1], buffer[2]];
    const looksLikeImage =
      (signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff) ||
      (signature[0] === 0x89 && signature[1] === 0x50 && signature[2] === 0x4e) ||
      (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP");
    if (!looksLikeImage) {
      return fail("invalid_file", "The file contents do not match the image type that was declared.");
    }

    const ext = parsedInput.mime === "image/png" ? "png" : parsedInput.mime === "image/webp" ? "webp" : "jpg";
    const key = `news/${new Date().toISOString().slice(0, 10).replaceAll("-", "")}/${randomUUID()}.${ext}`;

    try {
      await putObject(key, buffer, parsedInput.mime);
    } catch (error) {
      console.error("[news] cover write failed", error);
      return fail("storage", "The image could not be stored. Try again in a moment.");
    }

    const url = publicUrlFor(key);
    const { publications, uploads } = await collections();
    await uploads.insertOne({
      key,
      ownerType: "publication",
      ownerId: parsedInput.id ?? null,
      uploadedBy: `user:${staffUser.id}`,
      filename: parsedInput.filename,
      mime: parsedInput.mime,
      bytes: buffer.byteLength,
      sha256: "",
      status: parsedInput.id ? "confirmed" : "pending",
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
    });
    if (parsedInput.id) {
      await publications.updateOne(
        { _id: new ObjectId(parsedInput.id) },
        { $set: { coverImage: url, coverAlt: parsedInput.filename, updatedAt: new Date() } },
      );
    }

    await audit({
      actor: actorOf(staffUser),
      action: "publication.cover",
      entity: "publication",
      entityId: parsedInput.id ?? "unsaved",
      after: { key, bytes: buffer.byteLength, driver: storageDriver() },
    });
    revalidateNews();
    return succeeded<CoverResult>({ url, key, alt: parsedInput.filename, external: Boolean(process.env.R2_PUBLIC_URL) });
  });

export const clearCoverAction = actionClient
  .inputSchema(idInput)
  .action(async ({ parsedInput }) => {
    const staffUser = await staff();
    if (!staffUser) return fail("forbidden", "Only the programme team can change a story’s image.");

    const { publications, uploads } = await collections();
    const before = await publications.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!before) return fail("not_found", "That story has been deleted.");

    await publications.updateOne(
      { _id: before._id! },
      { $set: { coverImage: null, coverAlt: null, updatedAt: new Date() } },
    );
    if (before.coverImage) {
      const key = keyFromPublicUrl(before.coverImage);
      if (key) await uploads.updateOne({ key }, { $set: { status: "pending", ownerId: null } });
    }
    await audit({
      actor: actorOf(staffUser),
      action: "publication.cover_clear",
      entity: "publication",
      entityId: parsedInput.id,
      before: { coverImage: before.coverImage },
      after: { coverImage: null },
    });
    revalidateNews();
    return succeeded({ id: parsedInput.id });
  });

function publicUrlFor(key: string) {
  const cdn = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (cdn) return `${cdn}/${key}`;
  const app = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${app}/api/storage/public/${key}`;
}

function keyFromPublicUrl(url: string) {
  try {
    const parsed = new URL(url, "http://local.invalid");
    const cdn = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
    const marker = "/api/storage/public/";
    if (cdn && parsed.toString().startsWith(`${cdn}/`)) return decodeURIComponent(parsed.pathname.slice(1));
    const at = url.indexOf(marker);
    return at >= 0 ? decodeURIComponent(url.slice(at + marker.length)) : null;
  } catch {
    return null;
  }
}

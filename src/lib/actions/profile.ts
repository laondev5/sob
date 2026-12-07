"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { idempotent } from "@/lib/idempotency";
import { limit } from "@/lib/rate-limit";
import { getSession, isStaff, roleOf } from "@/lib/session";
import { loadProfile, refreshProfileFiles, type ProfileData, type ProfileFile } from "@/lib/services/profile";

/**
 * Reads on this page are scoped by the session inside the service; these two
 * actions exist so a stale signed link can be re-minted and the card can be
 * re-read without a full navigation. Both refuse staff on purpose: a staff
 * member has their own screens, and this action returns a student's rows.
 */
async function subject() {
  const session = await getSession();
  if (!session) return null;
  if (isStaff(roleOf(session))) return null;
  return session;
}

function ipSeed() {
  return headers()
    .then((h) => h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local")
    .catch(() => "local");
}

const keySchema = z.string().min(8).max(64);

export const refreshProfileAction = actionClient.action(async () => {
  const session = await subject();
  if (!session) return fail("unauthorized", "Your session expired — please sign in again.");

  const rate = await limit(`profile:${session.user.id}`, 30, "10 m");
  if (!rate.ok) {
    return fail("rate_limited", "You have refreshed this page a few times. Wait a moment.");
  }

  try {
    const profile: ProfileData = await loadProfile(session.user.id);
    return succeeded(profile);
  } catch (error) {
    console.error("[profile] load failed", error);
    return fail("storage", "We could not read your record just now. Try again in a moment.");
  }
});

export const refreshDownloadLinksAction = actionClient
  .inputSchema(keySchema)
  .action(async ({ parsedInput }) => {
    const session = await subject();
    if (!session) return fail("unauthorized", "Your session expired — please sign in again.");

    const rate = await limit(`profile-links:${await ipSeed()}`, 12, "5 m");
    if (!rate.ok) {
      return fail("rate_limited", "Too many fresh links at once. Wait a minute before trying again.");
    }

    // The key is what a double-click sends twice; the stored result means the
    // second press returns the same links instead of minting another set.
    const outcome = await idempotent(
      `profile-links:${parsedInput}:${session.user.id}`,
      "profile.links",
      session.user.id,
      () => refreshProfileFiles(session.user.id),
      10 * 60_000,
    );

    if (outcome.kind === "busy") {
      return fail("busy", "Your links are already being refreshed. Give it a second.");
    }
    const files: ProfileFile[] = (outcome.value ?? []) as ProfileFile[];
    return succeeded({ files, replay: outcome.kind === "replay" });
  });

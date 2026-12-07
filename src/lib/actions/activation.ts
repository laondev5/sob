"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { completeActivation, inspectInvitation } from "@/lib/services/activation";
import { getSession } from "@/lib/session";

const activateSchema = z.object({ token: z.string().min(8).max(64) });

/** The page reads the invitation through this so the token is checked server-side. */
export const readInvitationAction = actionClient
  .inputSchema(activateSchema)
  .action(async ({ parsedInput }) => {
    const state = await inspectInvitation(parsedInput.token);
    if (state.kind !== "valid") return fail(state.kind, "That activation link is not usable.");
    const invitation = state.invitation;
    return succeeded({
      name: invitation.name,
      email: invitation.email,
      regId: invitation.regId,
      expiresAt: invitation.expiresAt.toISOString(),
    });
  });

/**
 * Called after the browser has completed sign-up. Nothing about the new account
 * is taken from the request — the user id and address come from the session the
 * sign-up just established.
 */
export const completeActivationAction = actionClient
  .inputSchema(activateSchema)
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    if (!session) {
      return fail("unauthorized", "Choose a password first — the account has not been created yet.");
    }
    const result = await completeActivation({
      userId: session.user.id,
      email: session.user.email,
      token: parsedInput.token,
    });
    if (!result.ok) return fail(result.code, result.message);

    revalidatePath("/portal");
    return succeeded({ regId: result.regId });
  });

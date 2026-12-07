"use server";

import { revalidatePath } from "next/cache";
import { actionClient, fail } from "@/lib/action-client";
import { markAllNotificationsRead, markNotificationsRead } from "@/lib/notifications";
import { getSession } from "@/lib/session";
import { markNotificationsReadSchema } from "@/lib/validation/notifications";

function refreshPortal() {
  revalidatePath("/portal");
  revalidatePath("/portal/notifications");
}

export const markNotificationsReadAction = actionClient
  .inputSchema(markNotificationsReadSchema)
  .action(async ({ parsedInput }) => {
    const session = await getSession();
    if (!session) return fail("unauthorized", "Your session expired — please sign in again.");

    const updated = await markNotificationsRead(session.user.id, parsedInput.ids);
    refreshPortal();
    return { ok: true as const, data: { updated } };
  });

export const markAllNotificationsReadAction = actionClient.action(async () => {
  const session = await getSession();
  if (!session) return fail("unauthorized", "Your session expired — please sign in again.");

  const updated = await markAllNotificationsRead(session.user.id);
  refreshPortal();
  return { ok: true as const, data: { updated } };
});

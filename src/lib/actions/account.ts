"use server";

import { z } from "zod";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit } from "@/lib/audit";
import { completePasswordChange } from "@/lib/services/account";
import { getSession, roleOf } from "@/lib/session";

/**
 * Called only after Better Auth's `changePassword` endpoint has succeeded in the
 * browser, to clear the first-login flag on the signed-in user's own record.
 */
export const passwordChangedAction = actionClient
  .inputSchema(z.object({}))
  .action(async () => {
    const session = await getSession();
    if (!session) return fail("forbidden", "Sign in again to finish changing your password.");
    const userId = session.user.id;
    const cleared = await completePasswordChange(userId);
    if (cleared) {
      await audit({
        actor: { user: { id: userId, email: session.user.email, role: roleOf(session) } },
        action: "account.password_changed",
        entity: "user",
        entityId: userId,
        after: { mustChangePassword: false },
      });
    }
    return succeeded({ cleared });
  });

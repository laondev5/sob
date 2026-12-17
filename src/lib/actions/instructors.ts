"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { audit, type Actor } from "@/lib/audit";
import { getDb } from "@/lib/db/client";
import { collections } from "@/lib/db/collections";
import type { Role, UserDoc } from "@/lib/db/types";
import { sendEmail } from "@/lib/email/send";
import { appOrigin } from "@/lib/google/config";
import { InstructorWelcomeEmail } from "@/emails/instructor-welcome";
import { limit } from "@/lib/rate-limit";
import { guardRole, roleOf } from "@/lib/session";
import {
  instructorCreateSchema,
  instructorDeleteSchema,
  instructorUpdateSchema,
  instructorWelcomeSchema,
} from "@/lib/validation/instructors";
import { randomBytes } from "crypto";

/**
 * Instructor account management for the programme office.
 *
 * `role` is `input: false` in Better Auth, so no sign-up form can mint an
 * instructor — this is the one place that does, the same way `pnpm db:admin` is
 * the one place that mints staff. Rules, all server-side:
 *  - `admin` creates and edits; `super_admin` deletes (same split as cohorts).
 *  - An instructor who still owns a month or hosts an upcoming class is not
 *    deletable: those references would otherwise point at nobody.
 *  - Passwords are hashed with Better Auth's own `hashPassword` and never logged;
 *    the audit row records `passwordChanged: true`, never the value.
 *  - A reset password revokes that instructor's existing sign-in sessions.
 */

const WRITE_ROLES: Role[] = ["admin", "super_admin"];
const DELETE_ROLES: Role[] = ["super_admin"];

async function writer(roles: Role[] = WRITE_ROLES) {
  const session = await guardRole(...roles);
  if (!session) return null;
  const actor: Actor = { user: { id: session.user.id, email: session.user.email, role: roleOf(session) } };
  return { id: session.user.id, actor };
}

function revalidateInstructors() {
  revalidatePath("/admin/instructors");
  revalidatePath("/admin/modules");
  revalidatePath("/admin");
  revalidatePath("/instructor");
  revalidatePath("/instructor/courses");
}

export type SaveInstructorResult = {
  id: string;
  name: string;
  email: string;
  created: boolean;
  emailSent: boolean;
  emailSkipped: boolean;
};

/**
 * Welcome mail carries a one-time link (24-hour expiry) for the instructor to set
 * their own password. No password is ever created or emailed by the office.
 */
async function sendInstructorWelcome(user: { id: string; name: string; email: string }, token: string) {
  return sendEmail({
    to: user.email,
    userId: user.id,
    subject: "Set your password — School of Biodiversity instructor account",
    template: "instructor_welcome",
    payload: { signInPath: "/instructor/sign-in" },
    react: InstructorWelcomeEmail({
      name: user.name,
      email: user.email,
      signInUrl: `${appOrigin()}/instructor/set-password?token=${token}`,
    }),
  });
}

export const createInstructorAction = actionClient
  .inputSchema(instructorCreateSchema)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can create instructor accounts.");

    const rate = await limit(`instructor:${who.id}`, 30, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of account changes at once. Give it a minute.");

    const { users, verifications } = await collections();
    const existing = await users.findOne({ email: parsedInput.email });
    if (existing) {
      return fail(
        "duplicate",
        `${parsedInput.email} already has an account (${existing.role ?? "student"}). Use a different address.`,
      );
    }

    const db = await getDb();
    const now = new Date();
    const userId = new ObjectId();
    const doc: UserDoc = {
      _id: userId,
      name: parsedInput.name,
      email: parsedInput.email,
      emailVerified: true,
      role: "instructor",
      mustChangePassword: false,
      image: null,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await users.insertOne(doc);
    } catch (error) {
      const e = error as { code?: number };
      if (e?.code === 11000) {
        return fail("duplicate", `${parsedInput.email} already has an account. Use a different address.`);
      }
      console.error("[instructor] create failed", error);
      return fail("storage", "The instructor account could not be created. Nothing was saved.");
    }

    // Generate a one-time token valid for 24 hours.
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    await verifications.insertOne({
      _id: new ObjectId(),
      identifier: `instructor-set-password:${token}`,
      value: String(userId),
      expiresAt,
    });

    const mail = await sendInstructorWelcome(
      {
        id: String(userId),
        name: parsedInput.name,
        email: parsedInput.email,
      },
      token,
    );

    await audit({
      actor: who.actor,
      action: "instructor.create",
      entity: "user",
      entityId: String(userId),
      after: {
        name: parsedInput.name,
        email: parsedInput.email,
        role: "instructor",
        passwordSet: false,
        welcomeEmail: mail.ok ? "sent" : mail.skipped ? "skipped" : "failed",
      },
    });
    revalidateInstructors();
    return succeeded<SaveInstructorResult>({
      id: String(userId),
      name: parsedInput.name,
      email: parsedInput.email,
      created: true,
      emailSent: mail.ok,
      emailSkipped: Boolean(mail.skipped),
    });
  });

export const sendInstructorWelcomeAction = actionClient
  .inputSchema(instructorWelcomeSchema)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can send instructor welcome emails.");

    const rate = await limit(`instructor:${who.id}`, 30, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of account changes at once. Give it a minute.");

    const { users, verifications } = await collections();
    const target = await users.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!target) return fail("not_found", "That instructor account no longer exists.");
    if ((target.role ?? "student") !== "instructor") {
      return fail("forbidden", "That account is not an instructor account.");
    }

    // Check if they already have an account row (password set).
    const db = await getDb();
    const accounts = db.collection("account");
    const hasAccount = await accounts.findOne({ userId: target._id, providerId: "credential" });
    if (hasAccount) {
      return fail("forbidden", "This instructor has already set their password. Use the password reset flow instead.");
    }

    // Generate a fresh one-time token valid for 24 hours.
    const { randomBytes } = await import("crypto");
    const token = randomBytes(32).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    // Remove any existing tokens for this user.
    await verifications.deleteMany({ identifier: `instructor-set-password:*`, value: String(target._id) });
    await verifications.insertOne({
      _id: new ObjectId(),
      identifier: `instructor-set-password:${token}`,
      value: String(target._id),
      expiresAt,
    });

    const mail = await sendInstructorWelcome(
      {
        id: String(target._id),
        name: target.name,
        email: target.email,
      },
      token,
    );

    await audit({
      actor: who.actor,
      action: "instructor.welcome_email",
      entity: "user",
      entityId: String(target._id),
      after: {
        email: target.email,
        status: mail.ok ? "sent" : mail.skipped ? "skipped" : "failed",
      },
    });
    if (!mail.ok) {
      return fail(
        "email",
        mail.skipped
          ? "Email is not configured on this deployment, so nothing was sent."
          : "The welcome email could not be delivered right now. Try again in a moment.",
      );
    }
    return succeeded({
      id: String(target._id),
      name: target.name,
      email: target.email,
      sent: true,
    });
  });

export const updateInstructorAction = actionClient
  .inputSchema(instructorUpdateSchema)
  .action(async ({ parsedInput }) => {
    const who = await writer();
    if (!who) return fail("forbidden", "Only the programme team can edit instructor accounts.");

    const rate = await limit(`instructor:${who.id}`, 60, "10 m");
    if (!rate.ok) return fail("rate_limited", "That is a lot of account changes at once. Give it a minute.");

    const { users } = await collections();
    const target = await users.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!target) return fail("not_found", "That instructor account no longer exists.");
    if ((target.role ?? "student") !== "instructor") {
      return fail("forbidden", "That account is not an instructor account.");
    }

    if (parsedInput.email !== target.email) {
      const clash = await users.findOne({ email: parsedInput.email, _id: { $ne: target._id } });
      if (clash) return fail("duplicate", `${parsedInput.email} already belongs to another account.`);
    }

    const now = new Date();
    const password = parsedInput.password?.trim() ? parsedInput.password : null;
    const patch: Partial<UserDoc> = {
      name: parsedInput.name,
      email: parsedInput.email,
      updatedAt: now,
      ...(password ? { mustChangePassword: true } : {}),
    };

    const db = await getDb();
    const accounts = db.collection("account");
    try {
      await users.updateOne({ _id: target._id! }, { $set: patch });
      if (password) {
        const hash = await hashPassword(password);
        const had = await accounts.findOne({ userId: target._id, providerId: "credential" });
        if (had) {
          await accounts.updateOne(
            { _id: had._id },
            { $set: { password: hash, updatedAt: now } },
          );
        } else {
          await accounts.insertOne({
            _id: new ObjectId(),
            accountId: String(target._id),
            providerId: "credential",
            password: hash,
            userId: target._id,
            createdAt: now,
            updatedAt: now,
          });
        }
        /* A password reset signs the instructor out everywhere, matching the
           reset flow's own `revokeSessionsOnPasswordReset` behaviour. */
        const oid = target._id!;
        await db
          .collection("session")
          .deleteMany({ $or: [{ userId: String(oid) }, { userId: oid }] });
      }
    } catch (error) {
      console.error("[instructor] update failed", error);
      return fail("storage", "The changes could not be saved. Reload and try again.");
    }

    await audit({
      actor: who.actor,
      action: "instructor.update",
      entity: "user",
      entityId: String(target._id),
      before: { name: target.name, email: target.email },
      after: {
        name: parsedInput.name,
        email: parsedInput.email,
        passwordChanged: Boolean(password),
        ...(password ? { mustChangePassword: true } : {}),
      },
    });
    revalidateInstructors();
    revalidatePath("/instructor/calendar");
    return succeeded({
      id: String(target._id),
      name: parsedInput.name,
      email: parsedInput.email,
      passwordChanged: Boolean(password),
      mustChangePassword: Boolean(password),
    });
  });

export const deleteInstructorAction = actionClient
  .inputSchema(instructorDeleteSchema)
  .action(async ({ parsedInput }) => {
    const who = await writer(DELETE_ROLES);
    if (!who) return fail("forbidden", "Only a super admin can delete an instructor account.");

    const { users, modules, sessions, googleConnections } = await collections();
    const target = await users.findOne({ _id: new ObjectId(parsedInput.id) });
    if (!target) return fail("not_found", "That instructor account has already been deleted.");
    if ((target.role ?? "student") !== "instructor") {
      return fail("forbidden", "That account is not an instructor account.");
    }
    const id = String(target._id);

    const [courses, upcoming] = await Promise.all([
      modules.countDocuments({ instructorId: id }),
      sessions.countDocuments({
        hostUserId: id,
        startsAt: { $gte: new Date() },
        status: { $ne: "cancelled" },
      }),
    ]);
    if (courses > 0) {
      return fail(
        "assigned",
        `${target.name} still owns ${courses} course month${courses === 1 ? "" : "s"}. Reassign or unassign them before deleting the account.`,
      );
    }
    if (upcoming > 0) {
      return fail(
        "hosting",
        `${target.name} hosts ${upcoming} upcoming class${upcoming === 1 ? "" : "es"}. Move those classes to another host before deleting the account.`,
      );
    }

    const oid = target._id!;
    const match = { $or: [{ userId: id }, { userId: oid }] };
    const db = await getDb();
    try {
      await Promise.all([
        users.deleteOne({ _id: oid }),
        db.collection("session").deleteMany(match),
        db.collection("account").deleteMany(match),
        googleConnections.deleteMany({ userId: id }),
      ]);
    } catch (error) {
      console.error("[instructor] delete failed", error);
      return fail("storage", "The account could not be deleted. Nothing was removed — try again.");
    }

    await audit({
      actor: who.actor,
      action: "instructor.delete",
      entity: "user",
      entityId: id,
      before: { name: target.name, email: target.email, role: "instructor" },
    });
    revalidateInstructors();
    return succeeded({ id, name: target.name });
  });

export const instructorSetPasswordAction = actionClient
  .inputSchema(
    z.object({
      token: z.string().min(8).max(128),
      password: z.string().min(10, "Use at least 10 characters.").max(200),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { verifications, users } = await collections();
    const doc = await verifications.findOne({ identifier: `instructor-set-password:${parsedInput.token}` });
    if (!doc) return fail("invalid_token", "This link is no longer valid. It may have already been used or has expired.");

    if (!(doc.expiresAt instanceof Date) || doc.expiresAt.getTime() < Date.now()) {
      return fail("expired", "This link has expired. Ask the programme office for a new one.");
    }

    const userId = new ObjectId(doc.value);
    const user = await users.findOne({ _id: userId });
    if (!user || user.role !== "instructor") {
      return fail("not_found", "This account no longer exists.");
    }

    const db = await getDb();
    const accounts = db.collection("account");

    try {
      await accounts.insertOne({
        _id: new ObjectId(),
        accountId: userId.toHexString(),
        providerId: "credential",
        password: await hashPassword(parsedInput.password),
        userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Delete the used token.
      await verifications.deleteOne({ _id: doc._id });

      await audit({
        actor: { user: { id: String(userId), email: user.email, role: "instructor" } },
        action: "instructor.set_password",
        entity: "user",
        entityId: String(userId),
        after: { passwordSet: true },
      });

      return succeeded({ id: String(userId), email: user.email });
    } catch (error) {
      const e = error as { code?: number };
      if (e?.code === 11000) {
        return fail("duplicate", "A password has already been set for this account.");
      }
      console.error("[instructor] set password failed", error);
      return fail("storage", "The password could not be saved. Try again.");
    }
  });

import { z } from "zod";

export const signInSchema = z.object({
  email: z.string().trim().min(1, "Enter your email address.").email(),
  password: z.string().min(1, "Enter your password.").max(200),
  rememberMe: z.boolean().optional(),
});

export const magicLinkSchema = z.object({
  email: z.string().trim().min(1, "Enter your email address.").email(),
});

/** Only same-site, relative paths are accepted as post-sign-in destinations. */
export function safeCallbackUrl(value: string | string[] | undefined) {
  if (typeof value !== "string") return null;
  return value.startsWith("/") && !value.startsWith("//") ? value : null;
}

/**
 * One hour, in the one place both the server config and the UI copy can read it:
 * `emailAndPassword.resetPasswordTokenExpiresIn` in src/lib/auth.ts sets the real
 * expiry, and the form and the email say how long a link lasts. If they drift, the
 * page tells someone their working link has expired, or a dead one is still live.
 */
export const RESET_TOKEN_TTL_SECONDS = 60 * 60;

/**
 * Mirrors the two numbers the server actually enforces: `minPasswordLength: 10` in
 * src/lib/auth.ts, and Better Auth's own `maxPasswordLength` of 128. A schema that
 * allows 200 characters accepts a password the server then refuses, which is the
 * worst moment to discover a rule — after both boxes have been typed into.
 */
const newPassword = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128, "Passwords longer than 128 characters are refused.");

const mustMatch = <T extends { password: string; confirm: string }>(value: T) =>
  value.password === value.confirm;

/**
 * `requestPasswordReset` looks the account up by the exact string it was handed,
 * while sign-up and sign-in both lowercase first. Without `toLowerCase()` here, a
 * person who types `Abel@Pigds.org` gets the polite "check your email" answer and
 * no email ever arrives — a silent failure with no clue in it.
 */
export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Enter the email address you signed up with.")
    .email("That is not a valid email address."),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(8).max(64),
    password: newPassword,
    confirm: z.string().min(1, "Type it once more to be sure."),
  })
  .refine(mustMatch, { message: "The two passwords do not match.", path: ["confirm"] });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password.").max(200),
    password: newPassword,
    confirm: z.string().min(1, "Type it once more to be sure."),
    signOutEverywhere: z.boolean().optional(),
  })
  .refine(mustMatch, { message: "The two passwords do not match.", path: ["confirm"] })
  .refine((value) => value.password !== value.currentPassword, {
    message: "Choose a password you have not used here before.",
    path: ["password"],
  });

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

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

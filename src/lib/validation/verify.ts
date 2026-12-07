import { z } from "zod";

/**
 * One field, two shapes. A serial is printed on the certificate and contains
 * slashes (`SOB/CERT/2026/0007`); a verification token is the random code at the
 * end of the link the graduate shares. Both arrive in the same input because
 * asking an employer to tell them apart is asking for a support email.
 *
 * The character class deliberately excludes `?`, `#`, `:` and `/`-leading so a
 * pasted URL cannot smuggle a fragment into the lookup, and the length caps keep
 * a regex or an index scan bounded.
 */
const SERIAL = /^[A-Za-z0-9][A-Za-z0-9/_-]{3,63}$/;
const TOKEN = /^[A-Za-z0-9_-]{8,64}$/;

export const verifyLookupSchema = z.object({
  code: z
    .string()
    .trim()
    .min(4, "Enter the serial number or the code from the verification link.")
    .max(64, "That is longer than any certificate reference we issue.")
    .refine((value) => SERIAL.test(value) || TOKEN.test(value), {
      message: "Use the serial as printed, or the code from the end of the verification link.",
    }),
});

export type VerifyLookupInput = z.infer<typeof verifyLookupSchema>;

/** A serial is the only shape that contains a slash, so it decides the lookup. */
export function looksLikeSerial(value: string) {
  return value.includes("/");
}

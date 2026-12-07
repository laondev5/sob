import { z } from "zod";

/**
 * One schema, shared by the wizard and the server action. The client uses it to
 * show inline errors; the server uses it again because a request can arrive
 * without ever having run the client.
 */

const MIN_AGE = 16;
const MAX_AGE = 90;

const attachment = z.object({
  key: z.string().min(20).max(200),
  filename: z.string().min(1).max(160),
  mime: z.string().min(4).max(100),
  bytes: z.number().int().positive().max(64 * 1024 * 1024),
});

function notFuture(value: Date) {
  return value.getTime() <= Date.now();
}

export const applicationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name as it appears on your certificate.")
    .max(120, "That name is too long."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{9,18}$/, "Use your country code, e.g. +234 803 000 0000."),
  whatsapp: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{9,18}$/, "WhatsApp number needs a country code too.")
    .or(z.literal(""))
    .optional(),
  country: z.string().trim().min(2, "Enter your country.").max(60),
  city: z.string().trim().min(1, "Enter your city.").max(60),
  dob: z
    .coerce
    .date({ message: "Choose your date of birth." })
    .refine(notFuture, "Date of birth cannot be in the future.")
    .refine(
      (d) => {
        const years = (Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
        return years >= MIN_AGE && years <= MAX_AGE;
      },
      `Applicants must be at least ${MIN_AGE} years old.`,
    ),
  qualification: z
    .string()
    .trim()
    .min(2, "Select your highest qualification.")
    .max(80, "Keep the qualification short."),
  reason: z
    .string()
    .trim()
    .min(80, "Tell us a little more — 80 characters minimum.")
    .max(2000, "Please keep this under 2,000 characters."),
  olevel: attachment,
  photo: attachment,
  consent: z.literal(true, {
    message: "We need your consent before we can process your application.",
  }),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;

/** Sent with the final submit so a retry cannot create a second application. */
export const submitApplicationSchema = applicationSchema.extend({
  idempotencyKey: z.string().min(8).max(120),
  cohort: z.string().min(1).max(40).optional(),
});

export const trackSchema = z.object({
  ref: z
    .string()
    .trim()
    .min(5, "Enter the reference number from your receipt email.")
    .max(60)
    .regex(/^[A-Za-z0-9/_-]+$/, "That does not look like a reference number."),
  email: z.string().trim().toLowerCase().email("Enter the email address you applied with."),
});

export const uploadRequestSchema = z.object({
  kind: z.enum(["olevel", "passport", "avatar", "submission", "material"]),
  filename: z.string().min(1).max(200),
  mime: z.string().min(4).max(100),
  bytes: z.number().int().positive(),
});

export const QUALIFICATIONS = [
  "Senior School Certificate (O'Level)",
  "Ordinary National Diploma (OND)",
  "Higher National Diploma (HND)",
  "Bachelor's degree",
  "Postgraduate diploma",
  "Master's degree",
  "Doctorate",
  "Other",
] as const;

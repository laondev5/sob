import { z } from "zod";
import { objectId } from "./academic";

/**
 * Instructor accounts are created and edited by the programme office. The password
 * minimum mirrors `minPasswordLength` in `src/lib/auth.ts` (10): a shorter one
 * would save and then be refused at sign-in.
 */
export const instructorCreateSchema = z.object({
  name: z.string().trim().min(2, "Enter the instructor’s full name.").max(120, "Keep the name under 120 characters."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  password: z
    .string()
    .min(10, "Use at least 10 characters.")
    .max(200, "Keep the password under 200 characters."),
});

export const instructorUpdateSchema = z.object({
  id: objectId,
  name: z.string().trim().min(2, "Enter the instructor’s full name.").max(120, "Keep the name under 120 characters."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  /** Empty/absent leaves the current password alone. */
  password: z
    .union([z.literal(""), z.string().min(10, "Use at least 10 characters.").max(200)])
    .optional(),
});

export const instructorDeleteSchema = z.object({ id: objectId });
export const instructorWelcomeSchema = z.object({ id: objectId });

export type InstructorCreateInput = z.infer<typeof instructorCreateSchema>;
export type InstructorUpdateInput = z.infer<typeof instructorUpdateSchema>;

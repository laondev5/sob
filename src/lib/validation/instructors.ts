import { z } from "zod";
import { objectId } from "./academic";

/**
 * Instructor accounts are created by the programme office without a password.
 * A one-time link is emailed to the instructor, valid for 24 hours, to set their
 * own password. This is the same pattern as the password reset flow.
 */
export const instructorCreateSchema = z.object({
  name: z.string().trim().min(2, "Enter the instructor’s full name.").max(120, "Keep the name under 120 characters."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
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

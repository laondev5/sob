import { z } from "zod";
import { assessmentSchema, objectId } from "./academic";

/** `assessmentSchema` refines to a Date; this recovers the input shape for form defaults. */
export type AssessmentInput = z.input<typeof assessmentSchema>;

export const questionBankSchema = z.object({
  assessmentId: objectId,
  rows: z.array(z.unknown()).max(200),
});

export const cohortParamSchema = z.object({ cohortId: objectId });

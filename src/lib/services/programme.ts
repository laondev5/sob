import type { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";
import type { ClassSessionDoc, CohortDoc, ModuleDoc } from "@/lib/db/types";

export async function listModules(): Promise<ModuleDoc[]> {
  const { modules } = await collections();
  return modules.find({}).sort({ position: 1 }).toArray();
}

/** Three assessments: months 3, 6 and 9. */
export function assessmentLabel(position: number): string {
  return position === 9 ? "Final exam" : `Assessment ${Math.ceil(position / 3)}`;
}

export type TrackCell = { label: string; short: string; isAssessment: boolean };

const PLACEHOLDER_SHORTS = [
  "Foundations",
  "Taxonomy",
  "Genetics",
  "Field methods",
  "Monitoring",
  "Community",
  "Policy",
  "Climate",
  "Capstone",
];

/** Month strip for the landing page; falls back to the published shape before the curriculum is seeded. */
export function trackCells(modules: ModuleDoc[]): TrackCell[] {
  if (modules.length === 0) {
    return PLACEHOLDER_SHORTS.map((_, index) => {
      const position = index + 1;
      const isAssessment = position % 3 === 0;
      return {
        label: `M${position}`,
        short: isAssessment ? assessmentLabel(position) : PLACEHOLDER_SHORTS[index],
        isAssessment,
      };
    });
  }
  return modules.map((module) => ({
    label: `M${module.position}`,
    short: module.isAssessment ? assessmentLabel(module.position) : module.short,
    isAssessment: module.isAssessment,
  }));
}

/** Published class dates keyed by module position, for the public curriculum page. */
export async function sessionDatesByModule(
  cohortId: ObjectId | null,
): Promise<Map<number, Date>> {
  if (!cohortId) return new Map();
  const { sessions } = await collections();
  const rows = await sessions
    .find({ cohortId, status: { $ne: "cancelled" } }, { projection: { modulePosition: 1, startsAt: 1 } })
    .sort({ startsAt: 1 })
    .toArray();
  const map = new Map<number, Date>();
  for (const row of rows as Pick<ClassSessionDoc, "modulePosition" | "startsAt">[]) {
    if (!map.has(row.modulePosition)) map.set(row.modulePosition, row.startsAt);
  }
  return map;
}

/** The cohort applications currently point at: the newest one still accepting or running. */
export async function currentCohort(): Promise<CohortDoc | null> {
  const { cohorts } = await collections();
  return cohorts
    .find({ status: { $in: ["draft", "open", "active"] }, archivedAt: null })
    .sort({ year: -1 })
    .limit(1)
    .next();
}

export type ProgrammeSetting = {
  name: string;
  timezone: string;
  contactEmail: string;
  checkInOpenMinutes: number;
  checkInCloseMinutes: number;
};

const SETTING_FALLBACK: ProgrammeSetting = {
  name: "PIGD School of Biodiversity",
  timezone: "Africa/Lagos",
  contactEmail: DEFAULT_CONTACT_EMAIL,
  checkInOpenMinutes: 10,
  checkInCloseMinutes: 15,
};

export async function programmeSetting(): Promise<ProgrammeSetting> {
  const { settings } = await collections();
  const doc = await settings.findOne({ key: "programme" });
  const value = (doc?.value ?? {}) as Partial<ProgrammeSetting>;
  return { ...SETTING_FALLBACK, ...value };
}

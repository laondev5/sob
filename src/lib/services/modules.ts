import { ObjectId } from "mongodb";
import { collections } from "@/lib/db/collections";
import { signedDownloadUrl } from "@/lib/storage";
import { assessmentLabel } from "./programme";
import type {
  AssignmentDoc,
  ClassSessionDoc,
  MaterialDoc,
  ModuleDoc,
} from "@/lib/db/types";

/**
 * A cohort either runs its own curriculum or falls back to the shared syllabus
 * (`cohortId: null`), so a student sees the union with their own overrides
 * winning on a duplicated position.
 */
export async function modulesForCohort(cohortId: ObjectId | null): Promise<ModuleDoc[]> {
  if (!cohortId) return [];
  const { modules } = await collections();
  const rows = await modules
    .find({ $or: [{ cohortId: null }, { cohortId }] })
    .sort({ position: 1 })
    .toArray();
  const byPosition = new Map<number, ModuleDoc>();
  for (const row of rows) {
    const existing = byPosition.get(row.position);
    if (!existing || (row.cohortId && !existing.cohortId)) byPosition.set(row.position, row);
  }
  return [...byPosition.values()].sort((a, b) => a.position - b.position);
}

export type ModuleProgress = {
  id: string;
  position: number;
  title: string;
  short: string;
  summary: string;
  facilitator: string;
  icon: string;
  topics: string[];
  outcomes: string[];
  isAssessment: boolean;
  classesTotal: number;
  classesAttended: number;
  materials: number;
  assignmentsTotal: number;
  assignmentsSubmitted: number;
  nextClassAt: Date | null;
  progress: number;
};

/**
 * One read for the whole module grid. Doing this per card would be nine count
 * queries on every render of the page, and the page is the first thing a student
 * opens after a class.
 */
export async function moduleProgress(
  cohortId: ObjectId,
  userId: string,
  now = new Date(),
): Promise<ModuleProgress[]> {
  const { sessions, attendance, materials, assignments, submissions } = await collections();
  const modules = await modulesForCohort(cohortId);
  const moduleIds = modules.map((module) => module._id).filter((id): id is ObjectId => Boolean(id));

  const [classRows, attended, materialRows, assignmentRows, submissionRows] = await Promise.all([
    sessions
      .find(
        { cohortId, status: { $ne: "cancelled" } },
        { projection: { modulePosition: 1, startsAt: 1, endsAt: 1, status: 1 } },
      )
      .sort({ startsAt: 1 })
      .toArray(),
    attendance
      .find(
        { cohortId, userId, status: { $in: ["present", "late"] } },
        { projection: { sessionId: 1 } },
      )
      .toArray(),
    // By module, not by cohort: a shared-syllabus month's materials carry `cohortId: null`
    // and still belong to every cohort running that month.
    moduleIds.length
      ? materials
          .find({ moduleId: { $in: moduleIds }, published: true }, { projection: { moduleId: 1 } })
          .toArray()
      : Promise.resolve([]),
    assignments
      .find({ cohortId, status: { $ne: "draft" } }, { projection: { moduleId: 1, _id: 1 } })
      .toArray(),
    submissions.find({ cohortId, userId }, { projection: { assignmentId: 1 } }).toArray(),
  ]);

  const attendedIds = new Set(attended.map((row) => String(row.sessionId)));
  const presentByPosition = new Map<number, number>();
  const totalByPosition = new Map<number, number>();
  const nextByPosition = new Map<number, Date>();
  for (const row of classRows) {
    totalByPosition.set(row.modulePosition, (totalByPosition.get(row.modulePosition) ?? 0) + 1);
    if (row._id && attendedIds.has(String(row._id))) {
      presentByPosition.set(row.modulePosition, (presentByPosition.get(row.modulePosition) ?? 0) + 1);
    }
    if (row.startsAt > now && !nextByPosition.has(row.modulePosition)) {
      nextByPosition.set(row.modulePosition, row.startsAt);
    }
  }

  const materialCount = new Map<string, number>();
  for (const row of materialRows) {
    if (!row.moduleId) continue;
    const key = String(row.moduleId);
    materialCount.set(key, (materialCount.get(key) ?? 0) + 1);
  }

  const assignmentTotals = new Map<string, number>();
  const submittedAssignments = new Set(
    submissionRows.map((row) => String(row.assignmentId)),
  );
  const submittedCount = new Map<string, number>();
  for (const row of assignmentRows) {
    if (!row.moduleId) continue;
    const key = String(row.moduleId);
    assignmentTotals.set(key, (assignmentTotals.get(key) ?? 0) + 1);
    if (row._id && submittedAssignments.has(String(row._id))) {
      submittedCount.set(key, (submittedCount.get(key) ?? 0) + 1);
    }
  }

  return modules.map((module) => {
    const id = module._id ? String(module._id) : "";
    const classesTotal = totalByPosition.get(module.position) ?? 0;
    const classesAttended = presentByPosition.get(module.position) ?? 0;
    const assignmentsTotal = assignmentTotals.get(id) ?? 0;
    const assignmentsSubmitted = submittedCount.get(id) ?? 0;
    // Attendance carries the term; an unpublished module with no classes is 0%, not NaN.
    const progress = Math.round(
      (classesTotal
        ? (classesAttended / classesTotal) * 0.7
        : 0) +
        (assignmentsTotal ? (assignmentsSubmitted / assignmentsTotal) * 0.3 : 0),
    );
    return {
      id,
      position: module.position,
      title: module.title,
      short: module.short,
      summary: module.summary,
      facilitator: module.facilitator,
      icon: module.icon,
      topics: module.topics,
      outcomes: module.outcomes,
      isAssessment: module.isAssessment,
      classesTotal,
      classesAttended,
      materials: materialCount.get(id) ?? 0,
      assignmentsTotal,
      assignmentsSubmitted,
      nextClassAt: nextByPosition.get(module.position) ?? null,
      progress,
    };
  });
}

export type ModuleDetail = {
  module: ModuleDoc;
  classes: ClassSessionDoc[];
  materials: MaterialRow[];
  assignments: AssignmentRow[];
};

export type MaterialRow = {
  id: string;
  title: string;
  kind: MaterialDoc["kind"];
  note: string | null;
  href: string;
  filename: string | null;
  bytes: number | null;
  isExternal: boolean;
  createdAt: Date;
};

export type AssignmentRow = {
  id: string;
  title: string;
  dueAt: Date;
  openAt: Date;
  marks: number;
  status: AssignmentDoc["status"];
};

/** Everything the outside world may see about a material: never the raw key. */
export async function toMaterialRow(material: MaterialDoc): Promise<MaterialRow> {
  const direct = material.kind === "link" ? material.url : null;
  const href = direct ?? (material.uploadKey
    ? await signedDownloadUrl(material.uploadKey, material.filename ?? material.title)
    : (material.url ?? ""));
  return {
    id: String(material._id),
    title: material.title,
    kind: material.kind,
    note: material.note ?? null,
    href,
    filename: material.filename ?? null,
    bytes: material.bytes ?? null,
    isExternal: material.kind === "link" || !material.uploadKey,
    createdAt: material.createdAt,
  };
}

export async function moduleDetail(
  cohortId: ObjectId,
  moduleId: string,
): Promise<ModuleDetail | null> {
  if (!ObjectId.isValid(moduleId)) return null;
  const oid = new ObjectId(moduleId);
  const [{ modules, sessions, materials, assignments }, all] = await Promise.all([
    collections(),
    modulesForCohort(cohortId),
  ]);
  const module =
    all.find((item) => String(item._id) === moduleId) ?? (await modules.findOne({ _id: oid }));
  if (!module || (module.cohortId && String(module.cohortId) !== String(cohortId))) return null;

  const [classRows, materialRows, assignmentRows] = await Promise.all([
    sessions
      .find({ cohortId, modulePosition: module.position, status: { $ne: "cancelled" } })
      .sort({ startsAt: 1 })
      .toArray(),
    materials.find({ moduleId: oid, published: true }).sort({ createdAt: -1 }).toArray(),
    assignments.find({ cohortId, moduleId: oid, status: { $ne: "draft" } }).sort({ dueAt: 1 }).toArray(),
  ]);

  return {
    module,
    classes: classRows,
    materials: await Promise.all(materialRows.map((row) => toMaterialRow(row))),
    assignments: assignmentRows.map((row) => ({
      id: String(row._id),
      title: row.title,
      dueAt: row.dueAt,
      openAt: row.openAt,
      marks: row.marks,
      status: row.status,
    })),
  };
}

export function moduleHeading(module: ModuleDoc) {
  return module.isAssessment ? assessmentLabel(module.position) : `Module ${String(module.position).padStart(2, "0")}`;
}

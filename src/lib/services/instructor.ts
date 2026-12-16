import "server-only";
import { ObjectId, type Filter } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { ClassSessionDoc, ModuleDoc } from "@/lib/db/types";
import type { TeachingScope } from "./teaching";

/**
 * Reads for the instructor workspace. Everything is scoped by `TeachingScope`:
 * an instructor sees the months assigned to them and the classes they host or
 * that sit at their months' positions; staff entering as themselves see every
 * course and class; staff acting as an instructor see that instructor's world.
 */

export type InstructorCourse = {
  id: string;
  position: number;
  title: string;
  short: string;
  summary: string;
  facilitator: string;
  icon: string;
  isAssessment: boolean;
  topics: number;
  outcomes: number;
  shared: boolean;
  cohortId: string | null;
  cohortName: string | null;
  instructorId: string | null;
  classesTotal: number;
  classesUpcoming: number;
  materialsTotal: number;
  materialsPublished: number;
};

/** Modules that belong to this scope, with their class and material counts. */
export async function instructorCourses(scope: TeachingScope): Promise<InstructorCourse[]> {
  const { modules, materials, sessions, cohorts } = await collections();
  const moduleFilter: Filter<ModuleDoc> = scope.overseesAll ? {} : { instructorId: scope.ownerId };
  const rows = await modules.find(moduleFilter).sort({ position: 1 }).limit(200).toArray();
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row._id!).filter(Boolean);
  const positions = Array.from(new Set(rows.map((row) => row.position)));
  const cohortIds = rows
    .map((row) => row.cohortId)
    .filter((id): id is ObjectId => Boolean(id));

  const [classRows, materialAgg, cohortRows] = await Promise.all([
    sessions
      .find(
        { modulePosition: { $in: positions }, status: { $ne: "cancelled" } },
        { projection: { cohortId: 1, modulePosition: 1, startsAt: 1 } },
      )
      .limit(4000)
      .toArray(),
    materials
      .aggregate<{ _id: ObjectId; total: number; published: number }>([
        { $match: { moduleId: { $in: ids } } },
        {
          $group: {
            _id: "$moduleId",
            total: { $sum: 1 },
            published: { $sum: { $cond: ["$published", 1, 0] } },
          },
        },
      ])
      .toArray(),
    cohortIds.length
      ? cohorts
          .find({ _id: { $in: cohortIds } }, { projection: { _id: 1, name: 1 } })
          .toArray()
      : Promise.resolve([]),
  ]);

  const now = new Date();
  const cohortName = new Map(cohortRows.map((row) => [String(row._id), row.name]));
  const materialByModule = new Map(
    materialAgg.map((row) => [String(row._id), { total: row.total, published: row.published }]),
  );

  return rows.map((row) => {
    const key = String(row._id);
    const inScope = classRows.filter((session) => {
      if (session.modulePosition !== row.position) return false;
      if (row.cohortId) return String(session.cohortId) === String(row.cohortId);
      return true;
    });
    const mats = materialByModule.get(key) ?? { total: 0, published: 0 };
    return {
      id: key,
      position: row.position,
      title: row.title,
      short: row.short,
      summary: row.summary,
      facilitator: row.facilitator,
      icon: row.icon,
      isAssessment: row.isAssessment,
      topics: row.topics?.length ?? 0,
      outcomes: row.outcomes?.length ?? 0,
      shared: !row.cohortId,
      cohortId: row.cohortId ? String(row.cohortId) : null,
      cohortName: row.cohortId ? (cohortName.get(String(row.cohortId)) ?? null) : null,
      instructorId: row.instructorId ?? null,
      classesTotal: inScope.length,
      classesUpcoming: inScope.filter((session) => session.startsAt >= now).length,
      materialsTotal: mats.total,
      materialsPublished: mats.published,
    };
  });
}

/**
 * The classes this scope teaches: everything for staff overseeing the programme;
 * otherwise classes hosted on the owner's Google account or sitting at a month
 * assigned to them.
 */
export async function scopeClassFilter(scope: TeachingScope): Promise<Filter<ClassSessionDoc>> {
  if (scope.overseesAll) return {};
  const { modules } = await collections();
  const owned = await modules
    .find({ instructorId: scope.ownerId }, { projection: { cohortId: 1, position: 1 } })
    .limit(200)
    .toArray();
  const or: Filter<ClassSessionDoc>[] = [{ hostUserId: scope.ownerId }];
  for (const module of owned) {
    or.push(
      module.cohortId
        ? { cohortId: module.cohortId, modulePosition: module.position }
        : { modulePosition: module.position },
    );
  }
  return { $or: or };
}

export async function instructorClasses(
  scope: TeachingScope,
  opts: { from?: Date; to?: Date; status?: ClassSessionDoc["status"]; limit?: number } = {},
): Promise<ClassSessionDoc[]> {
  const { sessions } = await collections();
  const scoped = await scopeClassFilter(scope);
  const filter: Filter<ClassSessionDoc> = { ...scoped };
  if (opts.from || opts.to) {
    filter.startsAt = {
      ...(opts.from ? { $gte: opts.from } : {}),
      ...(opts.to ? { $lt: opts.to } : {}),
    };
  }
  if (opts.status) filter.status = opts.status;
  return sessions
    .find(filter)
    .sort({ startsAt: 1 })
    .limit(opts.limit ?? 200)
    .toArray();
}

export async function instructorUpcoming(
  scope: TeachingScope,
  limit = 10,
  now = new Date(),
): Promise<ClassSessionDoc[]> {
  const { sessions } = await collections();
  const scoped = await scopeClassFilter(scope);
  return sessions
    .find({ ...scoped, startsAt: { $gte: now }, status: { $ne: "cancelled" } })
    .sort({ startsAt: 1 })
    .limit(limit)
    .toArray();
}

/** Sessions at one month's position, optionally narrowed to a cohort. */
export async function classesAtPosition(
  position: number,
  cohortId: ObjectId | null,
  limit = 100,
): Promise<ClassSessionDoc[]> {
  const { sessions } = await collections();
  return sessions
    .find(cohortId ? { cohortId, modulePosition: position } : { modulePosition: position })
    .sort({ startsAt: 1 })
    .limit(limit)
    .toArray();
}

/** The course row a class belongs to: the cohort's own copy wins, else the shared month. */
export function courseForClass(
  courses: InstructorCourse[],
  session: Pick<ClassSessionDoc, "cohortId" | "modulePosition">,
): InstructorCourse | null {
  const atPosition = courses.filter((course) => course.position === session.modulePosition);
  return (
    atPosition.find((course) => course.cohortId === String(session.cohortId)) ??
    atPosition.find((course) => course.shared) ??
    atPosition[0] ??
    null
  );
}

/* ── Student roster ─────────────────────────────────────────────────────── */

export type InstructorStudentRow = {
  userId: string;
  regId: string;
  fullName: string;
  email: string;
  status: "active" | "graduated" | "withdrawn" | "suspended";
  cohortId: string;
  cohortName: string;
  admittedAt: Date;
  attendancePercent: number | null;
  modulesEnrolled: number;
};

export type InstructorRosterResult = {
  rows: InstructorStudentRow[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  cohortIds: string[];
  cohortNames: Map<string, string>;
};

/**
 * The students this instructor teaches: everyone in the cohorts where the
 * instructor owns a module. Staff overseeing the programme see every student.
 */
export async function instructorRoster(
  scope: TeachingScope,
  opts: { q?: string; status?: string; page?: number; pageSize?: number } = {},
): Promise<InstructorRosterResult> {
  const { students, modules, cohorts, attendance } = await collections();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, opts.pageSize ?? 20));
  const q = opts.q?.trim() ?? "";
  const status = opts.status ?? "all";

  // Find the cohorts this instructor teaches in
  const moduleFilter: Filter<ModuleDoc> = scope.overseesAll
    ? {}
    : { instructorId: scope.ownerId };
  const ownedModules = await modules
    .find(moduleFilter, { projection: { cohortId: 1 } })
    .limit(200)
    .toArray();

  const cohortIds = Array.from(
    new Set(
      ownedModules.map((m) => m.cohortId).filter((id): id is ObjectId => Boolean(id)),
    ),
  );

  if (cohortIds.length === 0 && !scope.overseesAll) {
    return {
      rows: [],
      total: 0,
      page,
      pageSize,
      pages: 0,
      cohortIds: [],
      cohortNames: new Map(),
    };
  }

  // Build the student filter
  const filter: Record<string, unknown> = {};
  if (!scope.overseesAll) {
    filter.cohortId = { $in: cohortIds };
  }
  if (status !== "all") {
    filter.status = status;
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { fullName: new RegExp(escaped, "i") },
      { email: new RegExp(escaped, "i") },
      { regId: new RegExp(escaped, "i") },
    ];
  }

  // Fetch cohort names for the results
  const cohortRows = scope.overseesAll
    ? await cohorts.find({}, { projection: { _id: 1, name: 1 } }).limit(50).toArray()
    : await cohorts
        .find({ _id: { $in: cohortIds } }, { projection: { _id: 1, name: 1 } })
        .limit(50)
        .toArray();
  const cohortNames = new Map(cohortRows.map((r) => [String(r._id), r.name]));

  // Count modules per cohort for the "modules enrolled" column
  const moduleCounts = await modules
    .aggregate<{ _id: ObjectId; n: number }>([
      { $match: scope.overseesAll ? {} : { cohortId: { $in: cohortIds } } },
      { $group: { _id: "$cohortId", n: { $sum: 1 } } },
    ])
    .toArray();
  const modulesByCohort = new Map(
    moduleCounts.filter((r) => r._id).map((r) => [String(r._id), r.n]),
  );

  // Fetch students with pagination
  const [paged, total] = await Promise.all([
    students.find(filter).sort({ admittedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    students.countDocuments(filter),
  ]);

  const userIds = paged.map((s) => s.userId);

  // Batch attendance lookup
  const [creditRows, heldRows] = userIds.length
    ? await Promise.all([
        attendance
          .find({ userId: { $in: userIds }, status: { $in: ["present", "late"] } }, { projection: { userId: 1 } })
          .toArray(),
        attendance
          .aggregate<{ _id: string; n: number }>([
            { $match: { userId: { $in: userIds } } },
            { $group: { _id: "$userId", n: { $sum: 1 } } },
          ])
          .toArray(),
      ])
    : [[], []];

  const credited = new Map<string, number>();
  for (const row of creditRows as { userId: string }[]) {
    credited.set(row.userId, (credited.get(row.userId) ?? 0) + 1);
  }
  const heldByUser = new Map(
    (heldRows as { _id: string; n: number }[]).map((r) => [r._id, r.n]),
  );

  const rows: InstructorStudentRow[] = paged.map((student) => {
    const cohortKey = student.cohortId ? String(student.cohortId) : "";
    const attended = credited.get(student.userId) ?? 0;
    const held = heldByUser.get(student.userId) ?? 0;
    return {
      userId: student.userId,
      regId: student.regId || "",
      fullName: student.fullName,
      email: student.email,
      status: student.status,
      cohortId: cohortKey,
      cohortName: cohortNames.get(cohortKey) ?? "Unassigned cohort",
      admittedAt: student.admittedAt,
      attendancePercent: held === 0 ? null : Math.min(100, Math.round((attended / held) * 100)),
      modulesEnrolled: modulesByCohort.get(cohortKey) ?? 0,
    };
  });

  return {
    rows,
    total,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    cohortIds: cohortIds.map(String),
    cohortNames,
  };
}

/* ── Assignment monitoring ──────────────────────────────────────────────── */

export type InstructorAssignmentRow = {
  id: string;
  title: string;
  cohortId: string;
  cohortName: string;
  modulePosition: number | null;
  moduleTitle: string | null;
  marks: number;
  openAt: Date;
  dueAt: Date;
  status: "draft" | "published" | "closed";
  enrolled: number;
  submitted: number;
  graded: number;
  late: number;
};

export type InstructorAssignmentsResult = {
  rows: InstructorAssignmentRow[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
};

/**
 * Assignments in the cohorts this instructor teaches, with submission counts.
 * An instructor can see who has submitted and who hasn't, so they can follow up.
 */
export async function instructorAssignments(
  scope: TeachingScope,
  opts: { q?: string; status?: string; page?: number; pageSize?: number } = {},
): Promise<InstructorAssignmentsResult> {
  const { assignments, submissions, modules, cohorts, students } = await collections();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, opts.pageSize ?? 20));
  const q = opts.q?.trim() ?? "";
  const status = opts.status ?? "all";

  // Find the cohorts this instructor teaches in
  const moduleFilter: Filter<ModuleDoc> = scope.overseesAll
    ? {}
    : { instructorId: scope.ownerId };
  const ownedModules = await modules
    .find(moduleFilter, { projection: { cohortId: 1 } })
    .limit(200)
    .toArray();

  const cohortIds = Array.from(
    new Set(
      ownedModules.map((m) => m.cohortId).filter((id): id is ObjectId => Boolean(id)),
    ),
  );

  if (cohortIds.length === 0 && !scope.overseesAll) {
    return { rows: [], total: 0, page, pageSize, pages: 0 };
  }

  // Build assignment filter
  const filter: Record<string, unknown> = {};
  if (!scope.overseesAll) {
    filter.cohortId = { $in: cohortIds };
  }
  if (status !== "all") {
    filter.status = status;
  } else {
    filter.status = { $in: ["published", "closed"] };
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.title = new RegExp(escaped, "i");
  }

  // Fetch assignments with pagination
  const [paged, total] = await Promise.all([
    assignments.find(filter).sort({ dueAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    assignments.countDocuments(filter),
  ]);

  if (paged.length === 0) {
    return { rows: [], total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  // Fetch related data in parallel
  const assignmentIds = paged.map((a) => a._id!).filter((id): id is ObjectId => Boolean(id));
  const cohortIdsNeeded = Array.from(
    new Set(paged.map((a) => a.cohortId).filter((id): id is ObjectId => Boolean(id))),
  );
  const moduleIds = Array.from(
    new Set(paged.map((a) => a.moduleId).filter((id): id is ObjectId => Boolean(id))),
  );

  const [cohortRows, moduleRows, submissionAgg, studentCounts] = await Promise.all([
    cohorts
      .find({ _id: { $in: cohortIdsNeeded } }, { projection: { _id: 1, name: 1 } })
      .limit(50)
      .toArray(),
    modules
      .find({ _id: { $in: moduleIds } }, { projection: { _id: 1, position: 1, title: 1 } })
      .limit(50)
      .toArray(),
    submissions
      .aggregate<{
        _id: ObjectId;
        submitted: number;
        graded: number;
        late: number;
      }>([
        { $match: { assignmentId: { $in: assignmentIds } } },
        {
          $group: {
            _id: "$assignmentId",
            submitted: { $sum: 1 },
            graded: { $sum: { $cond: [{ $eq: ["$status", "graded"] }, 1, 0] } },
            late: { $sum: { $cond: [{ $eq: ["$status", "late"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
    students
      .aggregate<{ _id: ObjectId; n: number }>([
        { $match: { cohortId: { $in: cohortIdsNeeded }, status: "active" } },
        { $group: { _id: "$cohortId", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const cohortNames = new Map(cohortRows.map((r) => [String(r._id), r.name]));
  const moduleById = new Map(
    moduleRows.map((r) => [String(r._id), { position: r.position, title: r.title }]),
  );
  const submissionByAssignment = new Map(
    submissionAgg.map((r) => [String(r._id), r]),
  );
  const studentsByCohort = new Map(
    studentCounts.map((r) => [String(r._id), r.n]),
  );

  const rows: InstructorAssignmentRow[] = paged.map((assignment) => {
    const cohortKey = assignment.cohortId ? String(assignment.cohortId) : "";
    const subs = submissionByAssignment.get(String(assignment._id));
    const mod = assignment.moduleId ? moduleById.get(String(assignment.moduleId)) : null;
    return {
      id: String(assignment._id),
      title: assignment.title,
      cohortId: cohortKey,
      cohortName: cohortNames.get(cohortKey) ?? "Unknown cohort",
      modulePosition: mod?.position ?? null,
      moduleTitle: mod?.title ?? null,
      marks: assignment.marks,
      openAt: assignment.openAt,
      dueAt: assignment.dueAt,
      status: assignment.status,
      enrolled: studentsByCohort.get(cohortKey) ?? 0,
      submitted: subs?.submitted ?? 0,
      graded: subs?.graded ?? 0,
      late: subs?.late ?? 0,
    };
  });

  return {
    rows,
    total,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

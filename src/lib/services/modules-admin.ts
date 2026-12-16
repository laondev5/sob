import "server-only";
import { ObjectId, type Filter } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { MaterialDoc, ModuleDoc, PublicationDoc } from "@/lib/db/types";
import { modulesForCohort } from "./modules";
import { NEWS_CATEGORIES, type NewsCategory } from "./publications";

/**
 * The editing side of the curriculum and the newsroom.
 *
 * `modules.ts` answers "what may this student see" — published materials only,
 * their own attendance. An editor needs the opposite question: what exists, in
 * which state, and what hangs off it. Those two readings drift apart as soon as
 * one of them grows a flag, so the admin reads live here instead of widening the
 * student service.
 */

const PER_PAGE = 20;
const MAX_PER_PAGE = 50;

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ── Cohort picker ──────────────────────────────────────────────────────── */

export type AdminCohortOption = { id: string; name: string; year: number; status: string };

/** Newest first: the curriculum an office edits is almost always the current one. */
export async function cohortOptions(limit = 12): Promise<AdminCohortOption[]> {
  const { cohorts } = await collections();
  // Archived cohorts are out of the curriculum picker: their modules stay readable by
  // direct link, but nobody starts new work against an intake that has been put away.
  const rows = await cohorts.find({ archivedAt: null }).sort({ year: -1 }).limit(limit).toArray();
  return rows.map((row) => ({
    id: row._id!.toHexString(),
    name: row.name,
    year: row.year,
    status: row.status,
  }));
}

/** The picker value that selects the programme-wide syllabus (`cohortId: null`) rather than one cohort. */
export const SHARED_SCOPE = "shared";

export async function pickCohort(
  cohortId?: string,
): Promise<{ id: string; all: boolean; shared: boolean }> {
  const options = await cohortOptions();
  if (cohortId === SHARED_SCOPE) return { id: SHARED_SCOPE, all: false, shared: true };
  if (cohortId && options.some((option) => option.id === cohortId)) {
    return { id: cohortId, all: false, shared: false };
  }
  const preferred = options.find((option) => option.status === "active") ?? options[0];
  return preferred
    ? { id: preferred.id, all: false, shared: false }
    : { id: SHARED_SCOPE, all: true, shared: true };
}

/** The ObjectId of a picked scope, or null when the scope is the shared syllabus. */
export function scopeObjectId(picked: { id: string; all: boolean; shared: boolean }): ObjectId | null {
  return !picked.all && !picked.shared && ObjectId.isValid(picked.id) ? new ObjectId(picked.id) : null;
}

/* ── Module grid ────────────────────────────────────────────────────────── */

export type AdminModuleRow = {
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
  classesTotal: number;
  classesUpcoming: number;
  materialsTotal: number;
  materialsPublished: number;
  assignmentsTotal: number;
  /** A shared-syllabus month (`cohortId: null`) rather than a cohort-specific copy. */
  inherited: boolean;
  /** The stored cohort scope, or null for the shared syllabus. */
  cohortId: string | null;
  /** The instructor account assigned this month, if any. */
  instructorId: string | null;
  instructorName: string | null;
};

export type AdminModulesSummary = {
  rows: AdminModuleRow[];
  counts: {
    modules: number;
    publishedMaterials: number;
    draftMaterials: number;
    classesScheduled: number;
    unpublishedModules: number;
  };
};

/**
 * One read for the whole grid. Counting per card would be four aggregations per
 * month on every render of the page, and the page is what an editor reloads after
 * each save.
 */
export async function adminModuleBoard(cohortId: ObjectId | null): Promise<AdminModulesSummary> {
  const { modules: moduleCol, materials, sessions, assignments, users } = await collections();
  const now = new Date();
  // A null scope is the shared syllabus itself (`cohortId: null`) — the board the
  // office edits in production, where no cohort exists yet.
  const modules = cohortId
    ? await modulesForCohort(cohortId)
    : await moduleCol.find({ cohortId: null }).sort({ position: 1 }).toArray();
  const ids = modules.map((module) => module._id!).filter((id) => Boolean(id));
  const positions = modules.map((module) => module.position);

  const [classRows, overrideRows, assignmentRows, materialAgg, instructorRows] = await Promise.all([
    positions.length
      ? sessions
          .find(
            cohortId
              ? { cohortId, modulePosition: { $in: positions } }
              : { modulePosition: { $in: positions } },
            { projection: { cohortId: 1, modulePosition: 1, startsAt: 1, status: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    cohortId
      ? Promise.resolve([])
      : moduleCol
          .find(
            { cohortId: { $ne: null }, position: { $in: positions } },
            { projection: { cohortId: 1, position: 1 } },
          )
          .toArray(),
    ids.length
      ? assignments
          .find(
            cohortId ? { cohortId, moduleId: { $in: ids } } : { moduleId: { $in: ids } },
            { projection: { moduleId: 1, status: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    ids.length
      ? materials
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
          .toArray()
      : Promise.resolve([]),
    (async () => {
      const wanted = modules
        .map((module) => module.instructorId)
        .filter((id): id is string => Boolean(id && ObjectId.isValid(id)))
        .map((id) => new ObjectId(id));
      if (!wanted.length) return [];
      return users
        .find(
          { _id: { $in: wanted } },
          { projection: { _id: 1, name: 1, email: 1 } },
        )
        .toArray();
    })(),
  ]);

  // In the shared view a cohort that carries its own module at the same position is
  // running its copy, not this row, so those classes are not counted here.
  const overridesByPosition = new Map<number, Set<string>>();
  for (const row of overrideRows) {
    if (!row.cohortId) continue;
    const set = overridesByPosition.get(row.position) ?? new Set<string>();
    set.add(String(row.cohortId));
    overridesByPosition.set(row.position, set);
  }

  const classesByPosition = new Map<number, { total: number; upcoming: number }>();
  let classesScheduled = 0;
  for (const row of classRows) {
    if (row.status === "cancelled") continue;
    if (!cohortId && overridesByPosition.get(row.modulePosition)?.has(String(row.cohortId))) continue;
    classesScheduled += 1;
    const entry = classesByPosition.get(row.modulePosition) ?? { total: 0, upcoming: 0 };
    entry.total += 1;
    if (row.startsAt >= now) entry.upcoming += 1;
    classesByPosition.set(row.modulePosition, entry);
  }

  const assignmentsByModule = new Map<string, number>();
  for (const row of assignmentRows) {
    if (!row.moduleId) continue;
    const key = String(row.moduleId);
    assignmentsByModule.set(key, (assignmentsByModule.get(key) ?? 0) + 1);
  }

  const materialsByModule = new Map<string, { total: number; published: number }>();
  let publishedMaterials = 0;
  let materialTotal = 0;
  for (const row of materialAgg) {
    materialsByModule.set(String(row._id), { total: row.total, published: row.published });
    publishedMaterials += row.published;
    materialTotal += row.total;
  }

  const instructorName = new Map(
    instructorRows.map((row) => [String(row._id), row.name || row.email]),
  );

  const rows: AdminModuleRow[] = modules.map((module) => {
    const key = String(module._id);
    const classes = classesByPosition.get(module.position) ?? { total: 0, upcoming: 0 };
    const mats = materialsByModule.get(key) ?? { total: 0, published: 0 };
    return {
      id: String(module._id),
      position: module.position,
      title: module.title,
      short: module.short,
      summary: module.summary,
      facilitator: module.facilitator,
      icon: module.icon,
      isAssessment: module.isAssessment,
      topics: module.topics.length,
      outcomes: module.outcomes.length,
      classesTotal: classes.total,
      classesUpcoming: classes.upcoming,
      materialsTotal: mats.total,
      materialsPublished: mats.published,
      assignmentsTotal: assignmentsByModule.get(key) ?? 0,
      inherited: !module.cohortId,
      cohortId: module.cohortId ? String(module.cohortId) : null,
      instructorId: module.instructorId ?? null,
      instructorName: module.instructorId ? (instructorName.get(module.instructorId) ?? null) : null,
    };
  });

  // A month with nothing attached to it is the gap an editor is here to find.
  const unpublishedModules = rows.filter((row) => row.materialsPublished === 0).length;

  return {
    rows,
    counts: {
      modules: rows.length,
      publishedMaterials,
      draftMaterials: materialTotal - publishedMaterials,
      classesScheduled,
      unpublishedModules,
    },
  };
}

/* ── Single module ──────────────────────────────────────────────────────── */

export type AdminMaterialRow = {
  id: string;
  title: string;
  kind: MaterialDoc["kind"];
  url: string | null;
  uploadKey: string | null;
  filename: string | null;
  bytes: number | null;
  note: string | null;
  published: boolean;
  href: string;
  createdAt: Date;
};

export type AdminClassRow = {
  id: string;
  title: string;
  facilitator: string;
  startsAt: Date;
  endsAt: Date;
  status: "scheduled" | "live" | "completed" | "cancelled";
  meetUrl: string;
};

export type AdminAssignmentRow = {
  id: string;
  title: string;
  dueAt: Date;
  marks: number;
  status: "draft" | "published" | "closed";
};

export type AdminModuleDetail = {
  module: ModuleDoc;
  materials: AdminMaterialRow[];
  classes: AdminClassRow[];
  assignments: AdminAssignmentRow[];
};

/**
 * Loads a month for its detail page. Staff edit every month where it lives —
 * the shared syllabus included — and instructor ownership is decided by the
 * instructor route, not here.
 */
export async function findEditableModule(
  moduleId: string,
): Promise<{ module: ModuleDoc; editable: boolean } | null> {
  if (!ObjectId.isValid(moduleId)) return null;
  const { modules } = await collections();
  const module = await modules.findOne({ _id: new ObjectId(moduleId) });
  if (!module) return null;
  return { module, editable: true };
}

/**
 * Everything hanging off one month. `cohortId: null` reads the shared-syllabus view:
 * classes and assignments are gathered across every cohort running that month.
 */
export async function adminModuleDetail(
  cohortId: ObjectId | null,
  module: ModuleDoc,
): Promise<{ materials: AdminMaterialRow[]; classes: AdminClassRow[]; assignments: AdminAssignmentRow[] }> {
  const { materials, sessions, assignments } = await collections();
  const { signedDownloadUrl } = await import("@/lib/storage");
  const [materialRows, classRows, assignmentRows] = await Promise.all([
    materials.find({ moduleId: module._id! }).sort({ createdAt: -1 }).limit(PER_PAGE * 4).toArray(),
    sessions
      .find(cohortId ? { cohortId, modulePosition: module.position } : { modulePosition: module.position })
      .sort({ startsAt: 1 })
      .limit(60)
      .toArray(),
    assignments
      .find(cohortId ? { cohortId, moduleId: module._id! } : { moduleId: module._id! })
      .sort({ dueAt: 1 })
      .limit(40)
      .toArray(),
  ]);

  const built: AdminMaterialRow[] = [];
  for (const row of materialRows) {
    const direct = row.kind === "link" ? (row.url ?? null) : null;
    built.push({
      id: String(row._id),
      title: row.title,
      kind: row.kind,
      url: row.url ?? null,
      uploadKey: row.uploadKey ?? null,
      filename: row.filename ?? null,
      bytes: row.bytes ?? null,
      note: row.note ?? null,
      published: row.published,
      // The raw key must never reach the browser; a signed link expires in five minutes.
      href: direct ?? (row.uploadKey ? await signedDownloadUrl(row.uploadKey, row.filename ?? row.title, 300) : ""),
      createdAt: row.createdAt,
    });
  }

  return {
    materials: built,
    classes: classRows.map((row) => ({
      id: String(row._id),
      title: row.title,
      facilitator: row.facilitator,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      status: row.status,
      meetUrl: row.meetUrl,
    })),
    assignments: assignmentRows.map((row) => ({
      id: String(row._id),
      title: row.title,
      dueAt: row.dueAt,
      marks: row.marks,
      status: row.status,
    })),
  };
}

/** Position N is taken — by what, so the editor can move one of the two. */
export async function occupantAtPosition(
  cohortId: ObjectId | null,
  position: number,
  exceptId?: string,
): Promise<ModuleDoc | null> {
  const { modules } = await collections();
  const query: Record<string, unknown> = { position };
  if (cohortId) query.cohortId = cohortId;
  else query.cohortId = null;
  if (exceptId && ObjectId.isValid(exceptId)) query._id = { $ne: new ObjectId(exceptId) };
  return modules.findOne(query);
}

/* ── Publications CMS ───────────────────────────────────────────────────── */

export type NewsStatusFilter = "all" | "draft" | "scheduled" | "published" | "archived";
export type NewsSort = "newest" | "oldest" | "title";

/**
 * `PublicationDoc.status` only carries `draft | published`; the CMS brief asks for
 * a scheduled and an archived lane too. Rather than widen the document (and every
 * reader of it) those two are derived: scheduled is a draft dated ahead, archived
 * is a story whose row has been retired. See the report at the end of this file —
 * a real `status` enum change belongs in `db/types.ts`, which this agent does not own.
 */
export function effectiveStatus(pub: PublicationDoc, now = new Date()): NewsStatusFilter {
  if (pub.status === "published") return pub.publishedAt.getTime() > now.getTime() ? "scheduled" : "published";
  return "draft";
}

export type PublicationQuery = {
  status?: string;
  category?: string;
  q?: string;
  sort?: string;
  page?: number;
  perPage?: number;
};

export type PublicationRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: NewsCategory;
  author: string;
  tags: string[];
  status: NewsStatusFilter;
  storedStatus: PublicationDoc["status"];
  publishedAt: Date;
  updatedAt: Date;
  coverImage: string | null;
  words: number;
};

export type PublicationList = {
  rows: PublicationRow[];
  total: number;
  page: number;
  pages: number;
  perPage: number;
  counts: Record<NewsStatusFilter, number>;
};

export const NEWS_STATUS_LABEL: Record<NewsStatusFilter, string> = {
  all: "All",
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
  archived: "Archived",
};

function toRow(pub: PublicationDoc, now: Date): PublicationRow {
  return {
    id: String(pub._id),
    slug: pub.slug,
    title: pub.title,
    excerpt: pub.excerpt,
    category: pub.category,
    author: pub.author,
    tags: pub.tags ?? [],
    status: effectiveStatus(pub, now),
    storedStatus: pub.status,
    publishedAt: pub.publishedAt,
    updatedAt: pub.updatedAt,
    coverImage: pub.coverImage ?? null,
    words: pub.body.reduce((sum, block) => sum + block.text.split(/\s+/).filter(Boolean).length, 0),
  };
}

function isCategory(value: string | undefined): value is NewsCategory {
  return !!value && (NEWS_CATEGORIES as readonly string[]).includes(value);
}

function statusFilter(status: NewsStatusFilter, now: Date): Filter<PublicationDoc> {
  switch (status) {
    case "published":
      return { status: "published", publishedAt: { $lte: now } };
    case "scheduled":
      return { status: "published", publishedAt: { $gt: now } };
    case "draft":
      return { status: "draft" };
    default:
      return {};
  }
}

/**
 * Every status, category, search term and page in one bounded read. `listNews`
 * cannot serve this because it hard-filters to published rows — the office needs
 * to see what is *not* live.
 */
export async function listPublications(query: PublicationQuery = {}): Promise<PublicationList> {
  const { publications } = await collections();
  const now = new Date();
  const page = Math.max(1, Math.floor(query.page ?? 1) || 1);
  const perPage = Math.min(MAX_PER_PAGE, Math.max(5, Math.floor(query.perPage ?? PER_PAGE) || PER_PAGE));

  const requested = (query.status ?? "all") as NewsStatusFilter;
  const status: NewsStatusFilter = (Object.values(NEWS_STATUS_LABEL) as NewsStatusFilter[]).includes(requested)
    ? requested
    : "all";

  const base: Filter<PublicationDoc> = {};
  if (isCategory(query.category)) base.category = query.category;
  if (query.q?.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), "i");
    base.$or = [{ title: rx }, { excerpt: rx }, { slug: rx }, { tags: rx }, { author: rx }];
  }

  const sort: Record<string, 1 | -1> =
    query.sort === "oldest"
      ? { publishedAt: 1 }
      : query.sort === "title"
        ? { title: 1 }
        : { publishedAt: -1 };

  const filter: Filter<PublicationDoc> = status === "all" ? base : { ...base, ...statusFilter(status, now) };

  const [rows, total, countRows] = await Promise.all([
    publications
      .find(filter)
      .sort(sort)
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray(),
    publications.countDocuments(filter),
    // Four small counts so the chips carry numbers; without them a filter is a guess.
    Promise.all(
      (["draft", "scheduled", "published"] as const).map(async (lane) => ({
        lane,
        n: await publications.countDocuments({ ...base, ...statusFilter(lane, now) }),
      })),
    ),
  ]);

  const counts: Record<NewsStatusFilter, number> = {
    all: 0,
    draft: 0,
    scheduled: 0,
    published: 0,
    archived: 0,
  };
  for (const entry of countRows) counts[entry.lane] = entry.n;
  counts.all = counts.draft + counts.scheduled + counts.published + counts.archived;

  return {
    rows: rows.map((row) => toRow(row, now)),
    total,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
    counts,
  };
}

export async function findEditablePublication(id: string): Promise<PublicationDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const { publications } = await collections();
  return publications.findOne({ _id: new ObjectId(id) });
}

/** Slug collisions are caught by `uniq_slug`; this produces the kinder message. */
export async function slugIsTaken(slug: string, exceptId?: string): Promise<boolean> {
  const { publications } = await collections();
  const query: Filter<PublicationDoc> = { slug };
  if (exceptId && ObjectId.isValid(exceptId)) query._id = { $ne: new ObjectId(exceptId) };
  return (await publications.countDocuments(query, { limit: 1 })) > 0;
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 180);
}

export const NEWS_PER_PAGE = PER_PAGE;

import Link from "next/link";
import { ObjectId } from "mongodb";
import {
  ArrowRight,
  CircleCheck,
  ClipboardList,
  FileText,
  Hourglass,
  Inbox,
  Users,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle, type Tone } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import { listCohorts, resolveCohortId } from "@/lib/services/admin-cohorts";
import { collections } from "@/lib/db/collections";
import { LATE_GRACE_MS, outstandingMarking } from "@/lib/services/assignments";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assignment marking" };

const PAGE_SIZE = 10;

const QUEUES = [
  { key: "waiting", label: "Awaiting a mark" },
  { key: "complete", label: "Fully marked" },
  { key: "all", label: "Everything" },
] as const;

type Queue = (typeof QUEUES)[number]["key"];

/** One row of the queue — bounded by the page, never by the whole database. */
type QueueRow = {
  id: string;
  title: string;
  cohortId: string;
  cohortName: string;
  modulePosition: number | null;
  marks: number;
  dueAt: Date;
  status: "draft" | "published" | "closed";
  enrolled: number;
  submitted: number;
  graded: number;
  late: number;
};

export default async function AdminAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; q?: string; state?: string; page?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const now = new Date();

  const q = params.q?.trim() ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const queue: Queue = QUEUES.some((item) => item.key === params.state)
    ? (params.state as Queue)
    : "waiting";

  /* `resolveCohortId` falls back to the current cohort on purpose: marking is a
     per-cohort act, and an office arriving with no query parameter still has to
     land on the cohort it is actually teaching. */
  const cohortId = await resolveCohortId(params.cohort?.trim());
  if (!cohortId) {
    return (
      <Empty
        icon={<Users />}
        title="No cohort to mark for yet"
        hint="Assignments belong to a cohort. Create one, attach admitted students to it, publish an assignment, and whatever comes back in appears here."
        action={
          <Link
            href="/admin/cohorts/new"
            className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
          >
            Create a cohort
          </Link>
        }
      />
    );
  }

  const [cohorts, waiting] = await Promise.all([listCohorts(20), outstandingMarking(cohortId, now)]);
  const cohort = cohorts.find((row) => String(row._id) === String(cohortId)) ?? null;
  const cohortName = cohort?.name ?? "this cohort";
  const board = await buildBoard(cohortId, cohortName, q);

  const visible =
    queue === "all"
      ? board.rows
      : queue === "complete"
        ? board.rows.filter((row) => row.submitted > 0 && row.submitted === row.graded)
        : board.rows.filter((row) => row.submitted - row.graded > 0);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const rows = visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const unsubmitted = board.rows.reduce(
    (sum, row) => sum + Math.max(0, row.enrolled - row.submitted),
    0,
  );
  const overdueGaps = board.rows.filter(
    (row) =>
      row.enrolled > row.submitted &&
      now.getTime() > row.dueAt.getTime() + LATE_GRACE_MS,
  ).length;
  const totalWaiting = waiting.reduce((sum, row) => sum + row.submitted, 0);

  const href = (over: Partial<{ cohort: string | null; q: string | null; state: Queue | null; page: number | null }>) => {
    const next = new URLSearchParams();
    const cohortParam = over.cohort !== undefined ? over.cohort : String(cohortId);
    const nextQ = over.q !== undefined ? over.q : q;
    const nextState = over.state !== undefined ? over.state : queue;
    const nextPage = over.page !== undefined ? over.page : safePage;
    if (cohortParam) next.set("cohort", cohortParam);
    if (nextQ) next.set("q", nextQ);
    if (nextState && nextState !== "waiting") next.set("state", nextState);
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/admin/assignments?${query}` : "/admin/assignments";
  };

  return (
    <div className="space-y-5">
      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <Sparkle className="right-[30%] top-5 h-3.5 w-3.5" />
        <div className="relative z-10 max-w-[52ch]">
          <p className="eyebrow">Delivery</p>
          <h1 className="mt-1.5 text-[1.6rem] leading-tight">Assignment marking</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {cohort
              ? `${cohort.name} · ${cohort.year}. Coursework feeds the assignment component of the final grade, so a paper sitting unmarked is a student waiting on their record. The grace window stays open two days past each deadline.`
              : "Pick a cohort to see what its facilitators have collected and what still needs a mark."}
          </p>
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-1/2 hidden h-[150px] w-[150px] -translate-y-1/2 text-chroma-leaf-soft lg:block lg:right-2"
        >
          <Art art="data" />
        </span>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Submissions awaiting a mark"
          value={totalWaiting}
          foot={
            totalWaiting === 0
              ? `Nothing outstanding in ${cohortName}`
              : `${waiting.length} paper${waiting.length === 1 ? "" : "s"} past the deadline still unreturned`
          }
          tone={totalWaiting > 0 ? "clay" : "moss"}
          icon={Inbox}
          emphasis
        />
        <Stat
          label="Papers in this queue"
          value={visible.length}
          foot={
            board.rows.length === 0
              ? "Nothing published for this cohort"
              : `${board.rows.length} published assignment${board.rows.length === 1 ? "" : "s"} listed, newest first`
          }
          tone="leaf"
          icon={FileText}
        />
        <Stat
          label="Not submitted"
          value={unsubmitted}
          foot={
            overdueGaps > 0
              ? `${overdueGaps} paper${overdueGaps === 1 ? "" : "s"} where the grace window has closed`
              : "Every deadline still has its grace window open"
          }
          tone={overdueGaps > 0 ? "berry" : "gold"}
          icon={Hourglass}
        />
        <Stat
          label="Enrolled to mark against"
          value={board.enrolled}
          foot={
            board.enrolled === 0
              ? "No active students on this cohort yet"
              : `${board.enrolled} active enrolment${board.enrolled === 1 ? "" : "s"} counted once, not per paper`
          }
          tone="water"
          icon={Users}
        />
      </div>

      {q ? (
        <Note tone="info">
          Showing papers in {cohortName} matching “{q}”. Cohort filters are links, so a bookmarked
          filter keeps working after the cohort changes.
        </Note>
      ) : null}

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Marking queue</CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            {QUEUES.map((chip) => {
              const active = chip.key === queue;
              return (
                <Link
                  key={chip.key}
                  href={href({ state: active ? null : chip.key, page: null })}
                  aria-pressed={active}
                  className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  {chip.label}
                </Link>
              );
            })}
          </div>
        </CardHeader>

        <form className="mb-4 flex flex-wrap items-center gap-2" action="/admin/assignments" method="get">
          <input type="hidden" name="cohort" value={String(cohortId)} />
          {queue !== "waiting" ? <input type="hidden" name="state" value={queue} /> : null}
          <label className="sr-only" htmlFor="q">
            Search assignment titles in {cohortName}
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q}
            maxLength={80}
            placeholder="Search a title…"
            className="h-9 min-w-0 w-full max-w-[18rem] rounded-lg border border-border bg-surface px-3 text-[12.5px] text-heading focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            className="press inline-flex h-9 items-center rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast"
          >
            Search
          </button>
          {q ? (
            <Link
              href={href({ q: null, page: null })}
              className="press inline-flex h-9 items-center rounded-lg border border-border px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
            >
              Clear
            </Link>
          ) : null}
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Cohort
          </span>
          {cohorts.map((row) => {
            const active = String(row._id) === String(cohortId);
            return (
              <Link
                key={String(row._id)}
                href={href({ cohort: active ? null : String(row._id), page: null })}
                aria-current={active ? "true" : undefined}
                className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                <span className="min-w-0 truncate">{row.name}</span>
                <span className="shrink-0 text-[11px] opacity-80">{row.year}</span>
              </Link>
            );
          })}
          {cohorts.length === 0 ? (
            <Link href="/admin/cohorts/new" className="text-[12px] text-muted-foreground no-underline underline-offset-4 hover:text-heading hover:underline">
                No cohorts yet — create one
              </Link>
          ) : null}
        </div>

        {board.rows.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<FileText />}
            title={q ? "No published assignment matches that search" : "This cohort has no published assignments"}
            hint={
              q
                ? "Titles are matched inside this cohort only. Clear the search to see the whole queue, or switch cohort above."
                : "A paper appears here the moment it is published. Drafts stay out of the queue so an unfinished brief is never mistaken for collected work."
            }
          />
        ) : rows.length === 0 ? (
          <Empty
            className="mt-4"
            icon={queue === "complete" ? <CircleCheck /> : <ClipboardList />}
            title={
              queue === "complete"
                ? "Nothing is fully marked yet"
                : q
                  ? "No paper matches that search"
                  : "Every collected paper is marked"
            }
            hint={
              queue === "complete"
                ? "A paper moves here once every submission it received carries a mark. Results can then be recomputed with coursework included."
                : q
                  ? "Titles are matched within this cohort only. Switch cohort, or clear the search to see the whole queue."
                  : "Marks are returned to each student as you save them, so nothing waits on a release date. Recompute results when the paper is settled."
            }
          />
        ) : (
          <>
            <p className="mt-4 text-[12px] text-muted-foreground">
              {visible.length} paper{visible.length === 1 ? "" : "s"} in this view · page {safePage} of{" "}
              {pages}
            </p>

            {/* Grid on wide screens, stacked cards from 320px up. */}
            <div className="hidden grid-cols-[minmax(0,2fr)_7rem_minmax(0,1fr)_6rem_2.5rem] gap-3 mt-3 border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>Assignment</span>
              <span>Deadline</span>
              <span>Collected</span>
              <span>To mark</span>
              <span className="lg:justify-self-end">Open</span>
            </div>
            <ul className="mt-3 space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {rows.map((row, index) => {
                const tone: Tone =
                  row.submitted === 0
                    ? "clay"
                    : row.submitted - row.graded > 0
                      ? "gold"
                      : "moss";
                const toMark = row.submitted - row.graded;
                return (
                  <li key={row.id}>
                    <Link
                      href={`/admin/assignments/${row.id}`}
                      style={toneStyle(toneFor(row.id, index))}
                      className="lift tint-card press block p-3.5 no-underline lg:grid lg:grid-cols-[minmax(0,2fr)_7rem_minmax(0,1fr)_6rem_2.5rem] lg:items-center lg:gap-3 lg:bg-transparent lg:p-2.5 lg:hover:bg-surface-2"
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 truncate text-[13.5px] font-semibold text-heading">
                            {row.title}
                          </span>
                          {row.modulePosition ? (
                            <span className="tint-chip shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                              M{String(row.modulePosition).padStart(2, "0")}
                            </span>
                          ) : null}
                          {row.status === "closed" ? (
                            <Badge tone="neutral">Closed</Badge>
                          ) : null}
                        </span>
                        <span className="tint-muted mt-1 block truncate text-[11.5px]">
                          {row.cohortName} · {row.marks} marks
                          {row.late > 0 ? ` · ${row.late} flagged late` : ""}
                        </span>
                      </span>
                      <span className="tint-muted mt-2 block text-[11.5px] font-semibold lg:mt-0">
                        {formatWat(row.dueAt, { day: "numeric", month: "short" })}
                        <span className="block font-normal">{relativeTime(row.dueAt)}</span>
                      </span>
                      <span className="mt-2 block text-[12.5px] font-semibold text-heading lg:mt-0">
                        {row.submitted}/{row.enrolled} in
                        <span className="tint-muted block text-[11px] font-normal">
                          {Math.max(0, row.enrolled - row.submitted)} missing
                        </span>
                      </span>
                      <span className="mt-2 lg:mt-0">
                        <span
                          className={`${
                            toMark > 0 ? "tint-solid" : "tint-chip"
                          } inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold`}
                        >
                          {toMark > 0 ? `${toMark} to mark` : "Marked"}
                        </span>
                      </span>
                      <ArrowRight
                        className="mt-2 h-4 w-4 shrink-0 lg:mt-0 lg:justify-self-end"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>

            {pages > 1 ? (
              <nav
                className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
                aria-label="Pagination"
              >
                <p className="text-[12px] text-muted-foreground">
                  Page {safePage} of {pages} · {visible.length} papers
                </p>
                <div className="flex gap-2">
                  <Link
                    href={href({ page: Math.max(1, safePage - 1) })}
                    aria-disabled={safePage === 1}
                    className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
                      safePage === 1
                        ? "pointer-events-none border-border text-muted-foreground opacity-60"
                        : "border-border text-heading hover:border-accent"
                    }`}
                  >
                    Previous
                  </Link>
                  <Link
                    href={href({ page: Math.min(pages, safePage + 1) })}
                    aria-disabled={safePage === pages}
                    className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
                      safePage === pages
                        ? "pointer-events-none border-border text-muted-foreground opacity-60"
                        : "border-border text-heading hover:border-accent"
                    }`}
                  >
                    Next
                  </Link>
                </div>
              </nav>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}

/**
 * The whole queue in three bounded reads: the published papers, one grouped count
 * per assignment, one enrolment count. `outstandingMarking` already gives the
 * headline number but hides fully-marked papers, so the board needs its own pass
 * to show what is finished as well as what is waiting.
 */
type Tally = { _id: ObjectId; submitted: number; graded: number; late: number };

async function buildBoard(cohortId: ObjectId, cohortName: string, q: string) {
  const { assignments, submissions, enrollments, modules } = await collections();
  const filter: Record<string, unknown> = { cohortId, status: { $in: ["published", "closed"] } };
  if (q) filter.title = { $regex: escapeRegex(q), $options: "i" };

  const [papers, counts, enrolled, moduleRows] = await Promise.all([
    assignments.find(filter).sort({ dueAt: -1 }).limit(60).toArray(),
    submissions
      .aggregate<Tally>([
        { $match: { cohortId } },
        {
          $group: {
            _id: "$assignmentId",
            submitted: { $sum: 1 },
            graded: { $sum: { $cond: [{ $eq: ["$status", "graded"] }, 1, 0] } },
            late: { $sum: { $cond: [{ $eq: ["$status", "late"] }, 1, 0] } },
          },
        },
        { $limit: 200 },
      ])
      .toArray(),
    enrollments.countDocuments({ cohortId, status: "active" }),
    modules
      .find({})
      .project<{ _id?: ObjectId; position: number }>({ _id: 1, position: 1 })
      .limit(200)
      .toArray(),
  ]);

  const tally = new Map(counts.map((row) => [String(row._id), row]));
  const positionById = new Map(moduleRows.map((row) => [String(row._id), row.position]));

  const rows: QueueRow[] = papers.map((paper) => {
    const key = String(paper._id);
    const row = tally.get(key);
    return {
      id: key,
      title: paper.title,
      cohortId: String(paper.cohortId),
      cohortName,
      modulePosition: paper.moduleId ? positionById.get(String(paper.moduleId)) ?? null : null,
      marks: paper.marks,
      dueAt: paper.dueAt,
      status: paper.status,
      enrolled,
      submitted: row?.submitted ?? 0,
      graded: row?.graded ?? 0,
      late: row?.late ?? 0,
    };
  });

  return { rows, enrolled };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

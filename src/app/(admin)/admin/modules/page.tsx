import Link from "next/link";
import {
  BookOpen,
  CalendarClock,
  CircleExclamationPoint,
  Layers,
  Paperclip,
  Plus,
  Search,
} from "lucide-react";
import {
  FILTER_LABEL,
  MODULE_FILTERS,
  ModuleGrid,
  countWaiting,
  moduleState,
  type ModuleState,
} from "@/components/admin/modules-shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import {
  SHARED_SCOPE,
  adminModuleBoard,
  cohortOptions,
  pickCohort,
  scopeObjectId,
} from "@/lib/services/modules-admin";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Modules & materials" };

type FilterKey = "all" | ModuleState;

/** The board read is bounded by the 24-position track; no pagination needed. */
const MAX_ROWS = 48;

export default async function AdminModulesPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; status?: string; q?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;

  const cohortParam = params.cohort?.trim() ?? "";
  const requested = (params.status ?? "all") as FilterKey;
  const status: FilterKey = MODULE_FILTERS.some((item) => item.key === requested) ? requested : "all";
  const q = params.q?.trim() ?? "";

  /* `pickCohort` falls back to the active cohort when the URL names nothing, which
     is what an editor wants; `shared` selects the programme-wide syllabus and a
     malformed id never reaches Mongo as a filter. */
  const picked = await pickCohort(cohortParam || undefined);
  const scopeId = scopeObjectId(picked);

  const [cohorts, board] = await Promise.all([cohortOptions(), adminModuleBoard(scopeId)]);

  const selectedName = cohorts.find((row) => row.id === picked.id)?.name ?? null;
  const scopeLabel = picked.shared ? "Shared syllabus" : selectedName ?? "Cohort";
  const needle = q.toLowerCase();

  const matches = (state: FilterKey, row: (typeof board.rows)[number]) => {
    if (needle && !`${row.title} ${row.short} ${row.facilitator}`.toLowerCase().includes(needle)) {
      return false;
    }
    return state === "all" || moduleState(row) === state;
  };

  const counts: Record<FilterKey, number> = {
    all: board.rows.length,
    live: board.rows.filter((row) => matches("live", row)).length,
    waiting: board.rows.filter((row) => matches("waiting", row)).length,
    draft: board.rows.filter((row) => matches("draft", row)).length,
  };

  const visible = board.rows.filter((row) => matches(status, row)).slice(0, MAX_ROWS);
  /* Rows hidden by the search term still count toward the "invisible" tile, so the
     headline number does not change with what is typed in the box. */
  const invisibleToStudents = countWaiting(board.rows);

  const filterHref = (over: { cohort?: string | null; status?: string | null }) => {
    const next = new URLSearchParams();
    const cohort = over.cohort !== undefined ? over.cohort : cohortParam || picked.id;
    const nextStatus = over.status !== undefined ? over.status : status === "all" ? "" : status;
    if (cohort) next.set("cohort", cohort);
    if (nextStatus && nextStatus !== "all") next.set("status", nextStatus);
    if (q) next.set("q", q);
    const query = next.toString();
    return query ? `/admin/modules?${query}` : "/admin/modules";
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Months defined"
          value={board.counts.modules}
          foot={
            picked.shared
              ? "Programme-wide syllabus applied to every cohort"
              : `${selectedName ?? "Cohort"} · incl. shared syllabus`
          }
          tone="leaf"
          icon={BookOpen}
        />
        <Stat
          label="Materials live"
          value={board.counts.publishedMaterials}
          foot={
            board.counts.draftMaterials > 0
              ? `${board.counts.draftMaterials} still unpublished`
              : "Every attached material is published"
          }
          tone="gold"
          icon={Paperclip}
          emphasis
        />
        <Stat
          label="Invisible to students"
          value={invisibleToStudents}
          foot={
            invisibleToStudents > 0
              ? "No class scheduled yet — attach one from the timetable"
              : board.rows.length === 0
                ? "Nothing to schedule until a month exists"
                : "Every month has at least one class on the timetable"
          }
          tone={invisibleToStudents > 0 ? "clay" : "moss"}
          icon={CircleExclamationPoint}
        />
        <Stat
          label="Classes scheduled"
          value={board.counts.classesScheduled}
          foot={
            board.counts.unpublishedModules > 0
              ? `${board.counts.unpublishedModules} months with nothing to read`
              : "Each month has published material"
          }
          tone="water"
          icon={CalendarClock}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>{picked.shared ? "Shared syllabus" : `${scopeLabel} · nine-month track`}</CardTitle>
          <form method="GET" action="/admin/modules" className="relative w-full max-w-[17rem] md:ml-auto">
            <input type="hidden" name="cohort" value={cohortParam || picked.id} />
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            <label className="sr-only" htmlFor="module-q">
              Search modules by title or facilitator
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="module-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Title or facilitator"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
          <div className="w-full md:w-auto">
            <Link
              href={`/admin/modules/new${picked.id ? `?cohort=${encodeURIComponent(picked.id)}` : ""}`}
              className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast no-underline"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              New module
            </Link>
          </div>
        </CardHeader>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Scope
          </span>
          <Link
            href={filterHref({ cohort: picked.shared ? null : SHARED_SCOPE })}
            aria-current={picked.shared ? "true" : undefined}
            className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
              picked.shared
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="min-w-0 truncate">Shared syllabus</span>
          </Link>
          {cohorts.map((cohort) => {
            const active = !picked.shared && cohort.id === picked.id;
            return (
              <Link
                key={cohort.id}
                href={filterHref({ cohort: active ? null : cohort.id })}
                aria-current={active ? "true" : undefined}
                className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                <span className="min-w-0 truncate">{cohort.name}</span>
                <span className="shrink-0 text-[11px] opacity-80">{cohort.year}</span>
              </Link>
            );
          })}
          {cohorts.length === 0 ? (
            <Link
              href="/admin/cohorts/new"
              className="text-[12px] text-muted-foreground no-underline underline-offset-4 hover:text-heading hover:underline"
            >
              No cohorts yet — the shared syllabus is the whole programme for now
            </Link>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {MODULE_FILTERS.map((chip) => {
            const active = chip.key === status;
            return (
              <Link
                key={chip.key}
                href={filterHref({ status: active ? null : chip.key })}
                aria-pressed={active}
                className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {FILTER_LABEL[chip.key]}
                <span className="text-[11px] opacity-80">{counts[chip.key]}</span>
              </Link>
            );
          })}
        </div>

        {(q || status !== "all") && (
          <p className="mt-3 text-[12px] text-muted-foreground">
            {visible.length} month{visible.length === 1 ? "" : "s"} match
            {q ? ` for “${q}”` : ""}
            {status !== "all" ? ` · filter: ${FILTER_LABEL[status].toLowerCase()}` : ""}.
            <Link href="/admin/modules" className="ml-2 font-semibold text-accent-strong">
              Clear filters
            </Link>
          </p>
        )}

        <ModuleGrid
          rows={visible}
          board={board}
          filtered={Boolean(q) || status !== "all"}
          scopeNote={
            picked.shared
              ? cohorts.length === 0
                ? "No cohort exists yet, so the shared syllabus is the programme's only track."
                : "Shared syllabus — shown to every cohort that has not written its own copy of a month. Counts cover classes across all cohorts running it."
              : undefined
          }
        />

        <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
          <CircleExclamationPoint className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={2} aria-hidden="true" />
          A month only becomes visible to students once a class exists at its position. Materials are
          private-bucket files behind expiring signed links — publish them from the month record.
        </p>
      </Card>
    </div>
  );
}

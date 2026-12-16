import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CircleExclamationPoint, Paperclip } from "lucide-react";
import { Art, artKey } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { toneFor, toneStyle } from "@/components/ui/tint";
import type { AdminModuleRow, AdminModulesSummary } from "@/lib/services/modules-admin";

/**
 * Presentation helpers for the admin modules grid. Kept out of the page files so
 * the list and the detail route speak one status vocabulary without importing a
 * Server Component into another (which would drag `server-only` reads around).
 */

export type ModuleState = "live" | "waiting" | "draft";

/**
 * A module carries no `published` flag — visibility is derived. A student reaches
 * a month through its classes, so a month with nothing scheduled never appears on
 * the portal; a month with classes but no live material is listed but empty.
 * That derivation lives here, once.
 */
export function moduleState(row: AdminModuleRow): ModuleState {
  if (row.classesTotal === 0) return "waiting";
  if (row.materialsPublished === 0) return "draft";
  return "live";
}

const STATE_META: Record<
  ModuleState,
  { label: string; badge: "success" | "warn" | "neutral"; note: string }
> = {
  live: { label: "Visible", badge: "success", note: "Students can open this month" },
  waiting: { label: "No classes", badge: "warn", note: "Invisible to students until a class is scheduled" },
  draft: { label: "No live materials", badge: "neutral", note: "Listed, but nothing published to read yet" },
};

export function stateLabel(state: ModuleState): string {
  return STATE_META[state].label;
}

/** The filter chips and the row badge share this vocabulary. */
export const MODULE_FILTERS: Array<{ key: "all" | ModuleState; label: string }> = [
  { key: "all", label: "All" },
  { key: "live", label: "Visible" },
  { key: "waiting", label: "No classes" },
  { key: "draft", label: "No live materials" },
];

/** Chip label lookup so the page never re-types the same four strings. */
export const FILTER_LABEL = Object.fromEntries(
  MODULE_FILTERS.map((item) => [item.key, item.label]),
) as Record<"all" | ModuleState, string>;

/** A month with no class at its position is invisible on the portal. */
export function countWaiting(rows: AdminModuleRow[]): number {
  return rows.filter((row) => moduleState(row) === "waiting").length;
}

/**
 * A non-live row recedes without becoming unreadable: dashed border, the quieter
 * surface, colour only from tokens. No opacity tricks on text — it has to survive
 * dark mode and 200% font scaling.
 */
function shellClasses(muted: boolean, className?: string): string {
  return [
    "rounded-2xl border p-3.5",
    muted ? "border-dashed border-border bg-surface" : "border-border bg-surface-2",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function RowShell({
  href,
  muted,
  style,
  className,
  children,
}: {
  href?: string;
  muted: boolean;
  style?: CSSProperties;
  className?: string;
  children: ReactNode;
}) {
  if (!href) {
    return (
      <div style={style} className={shellClasses(muted, className)}>
        {children}
      </div>
    );
  }
  return (
    <Link href={href} style={style} className={`press block no-underline ${shellClasses(muted, className)}`}>
      {children}
    </Link>
  );
}

export function ModuleRow({
  row,
  index,
  showPositionChip = true,
  basePath = "/admin/modules",
  linkFor,
}: {
  row: AdminModuleRow;
  index: number;
  showPositionChip?: boolean;
  basePath?: string;
  /** Override the row link (e.g. to keep `?as=` on instructor routes). */
  linkFor?: (row: AdminModuleRow) => string;
}) {
  const state = moduleState(row);
  const meta = STATE_META[state];
  const tone = toneFor(row.id || String(row.position), index);
  return (
    <RowShell
      href={linkFor ? linkFor(row) : `${basePath}/${row.id}`}
      muted={state !== "live"}
      style={toneStyle(tone)}
      className="lg:grid lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_8.5rem_6rem_minmax(0,1.2fr)_5.5rem] lg:items-center lg:gap-3 lg:bg-transparent lg:p-2.5 lg:hover:bg-surface-2"
    >
      <span className="flex min-w-0 items-start gap-3">
        {showPositionChip ? (
          <span className="tint-chip mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11.5px] font-bold tabular-nums">
            {String(row.position).padStart(2, "0")}
          </span>
        ) : null}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[color:var(--tint,var(--accent))]"
            >
              <Art art={artKey(row.icon)} />
            </span>
            <span className="min-w-0 truncate text-[13.5px] font-semibold">{row.title}</span>
          </span>
          <span className="tint-muted block truncate text-[11.5px]">
            {row.isAssessment ? "Assessment month · " : ""}
            {row.short}
          </span>
        </span>
      </span>

      <span className="mt-2 block min-w-0 lg:mt-0">
        <span className="block truncate text-[12.5px]">{row.facilitator}</span>
        <span className="tint-muted block truncate text-[11px]">
          {row.topics} topic{row.topics === 1 ? "" : "s"} · {row.outcomes} outcome
          {row.outcomes === 1 ? "" : "s"}
        </span>
        <span className="tint-muted block truncate text-[11px]">
          {row.instructorName ? `Instructor: ${row.instructorName}` : "No instructor assigned"}
        </span>
      </span>

      <span className="mt-2 lg:mt-0">
        <Badge tone={meta.badge}>{meta.label}</Badge>
      </span>

      <span className="mt-2 block text-[12px] lg:mt-0">
        <span className="font-semibold">{row.classesTotal}</span>{" "}
        <span className="tint-muted">
          class{row.classesTotal === 1 ? "" : "es"}
          {row.classesUpcoming > 0 ? ` · ${row.classesUpcoming} ahead` : ""}
        </span>
      </span>

      <span className="mt-2 block min-w-0 text-[12px] lg:mt-0">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Paperclip className="h-3.5 w-3.5 shrink-0 tint-muted" strokeWidth={1.9} aria-hidden="true" />
          {row.materialsPublished}/{row.materialsTotal} live
        </span>
        <span className="tint-muted mt-0.5 block truncate">{meta.note}</span>
        {row.inherited ? (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold tint-muted">
            <BookOpen className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            Shared syllabus
          </span>
        ) : null}
      </span>

      <span className="mt-2 inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-accent-strong lg:mt-0 lg:justify-self-end">
        Edit
        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      </span>
    </RowShell>
  );
}

export function ModuleGrid({
  rows,
  board,
  filtered,
  basePath = "/admin/modules",
  clearHref = "/admin/modules",
  emptyTitle = "This cohort has no months defined yet",
  emptyHint = "Add a month, then attach classes to it from the timetable. Until a class exists at this position, students never see the module at all — that is by design, so a half-written syllabus cannot leak into the portal.",
  scopeNote = "Counts cover this cohort plus the shared syllabus it inherits.",
  linkFor,
}: {
  rows: AdminModuleRow[];
  board: AdminModulesSummary;
  /** True when a search term or status filter narrowed the list. */
  filtered: boolean;
  basePath?: string;
  clearHref?: string;
  emptyTitle?: string;
  emptyHint?: string;
  scopeNote?: string;
  linkFor?: (row: AdminModuleRow) => string;
}) {
  if (rows.length === 0) {
    return (
      <Empty
        icon={<BookOpen />}
        title={filtered ? "Nothing in this part of the track" : emptyTitle}
        hint={
          filtered
            ? "A month with no class attached is invisible to students, and a month with no published material shows them an empty page. Clear the filter to see the whole nine-month track."
            : emptyHint
        }
        action={
          filtered ? (
            <Link
              href={clearHref}
              className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
            >
              Show the whole track
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {/* Grid above lg, stacked cards below — six columns die at 390px. */}
      <div className="mt-4 hidden grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_8.5rem_6rem_minmax(0,1.2fr)_5.5rem] gap-3 border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
        <span>Month</span>
        <span>Facilitator</span>
        <span>Status</span>
        <span>Classes</span>
        <span>Materials</span>
        <span>
          <span className="sr-only">Edit</span>
        </span>
      </div>
      <ul className="space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
        {rows.map((row, index) => (
          <li key={row.id}>
            <ModuleRow row={row} index={index} basePath={basePath} linkFor={linkFor} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11.5px] text-muted-foreground">
        Showing {rows.length} of {board.rows.length} months. {scopeNote}
      </p>
    </>
  );
}

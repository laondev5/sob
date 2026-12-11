import Link from "next/link";
import { ArrowRight, ClipboardCheck, Gauge, Hourglass, Trophy } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { requireStudent } from "@/lib/session";
import { listAssessmentsForStudent } from "@/lib/services/assessments";
import { studentScope } from "@/lib/services/students";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assessments" };

const KIND_LABEL: Record<string, string> = {
  quarter_1: "Quarter 1 paper",
  quarter_2: "Quarter 2 paper",
  final: "Final examination",
};

const STATE_LABEL: Record<string, string> = {
  unpublished: "Not released",
  scheduled: "Scheduled",
  open: "Open now",
  closing: "Time running out",
  closed: "Closed",
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "open", label: "Can take" },
  { key: "attempted", label: "My attempts" },
  { key: "scheduled", label: "Scheduled" },
  { key: "closed", label: "Closed" },
] as const;

export default async function AssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const session = await requireStudent();
  const params = await searchParams;
  const scope = await studentScope(session.user.id);
  if (!scope) {
    return (
      <Empty
        icon={<ClipboardCheck />}
        title="No cohort assigned yet"
        hint="Quarterly papers and the final exam are set per cohort. Once admissions attach you to a cohort, every released paper appears here with its own window."
      />
    );
  }

  const now = new Date();
  const rows = await listAssessmentsForStudent(scope.cohortId, session.user.id, now);
  const active = FILTERS.some((item) => item.key === params.state) ? params.state! : "all";
  const visible =
    active === "all"
      ? rows
      : active === "open"
        ? rows.filter((row) => row.state === "open" || row.state === "closing")
        : active === "attempted"
          ? rows.filter((row) => row.attempt)
          : rows.filter((row) => row.state === active);

  const attempted = rows.filter((row) => row.attempt);
  const scored = attempted.filter((row) => row.attempt!.percent != null && row.resultsVisible);
  const average = scored.length
    ? Math.round(scored.reduce((sum, row) => sum + (row.attempt!.percent ?? 0), 0) / scored.length)
    : null;
  const nextOpen = [...rows]
    .filter((row) => row.state === "open" || row.state === "closing")
    .sort((a, b) => a.closeAt.getTime() - b.closeAt.getTime())[0];
  const nextScheduled = [...rows]
    .filter((row) => row.state === "scheduled")
    .sort((a, b) => a.openAt.getTime() - b.openAt.getTime())[0];
  const released = scored.length;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Papers released"
          value={rows.filter((row) => row.state !== "scheduled" && row.state !== "unpublished").length}
          foot={`${rows.length} on your cohort calendar`}
          tone="leaf"
          icon={ClipboardCheck}
        />
        <Stat
          label="Attempts made"
          value={attempted.length}
          foot={`${released} with a result you can see`}
          tone="gold"
          icon={Gauge}
        />
        <Stat
          label="Average so far"
          value={average === null ? "—" : `${average}%`}
          foot={average === null ? "Nothing marked yet" : "Only released results count"}
          tone="water"
          icon={Trophy}
          emphasis
        />
        <Stat
          label="Next window"
          value={
            nextOpen
              ? formatWat(nextOpen.closeAt, { hour: "2-digit", minute: "2-digit" })
              : nextScheduled
                ? formatWat(nextScheduled.openAt, { day: "numeric", month: "short" })
                : "—"
          }
          foot={
            nextOpen
              ? `Closes ${relativeTime(nextOpen.closeAt)}`
              : nextScheduled
                ? `Opens ${relativeTime(nextScheduled.openAt)}`
                : "Nothing scheduled"
          }
          tone="clay"
          icon={Hourglass}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Your papers</CardTitle>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((chip) => {
              const on = chip.key === active;
              const href = chip.key === "all" ? "/portal/assessments" : `/portal/assessments?state=${chip.key}`;
              const count =
                chip.key === "all"
                  ? rows.length
                  : chip.key === "open"
                    ? rows.filter((row) => row.state === "open" || row.state === "closing").length
                    : chip.key === "attempted"
                      ? attempted.length
                      : rows.filter((row) => row.state === chip.key).length;
              return (
                <Link
                  key={chip.key}
                  href={on ? "/portal/assessments" : href}
                  aria-pressed={on}
                  className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    on
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  {chip.label}
                  <span className="text-[11px] opacity-80">{count}</span>
                </Link>
              );
            })}
          </div>
        </CardHeader>

        {visible.length === 0 ? (
          <Empty
            icon={<ClipboardCheck />}
            title={active === "all" ? "No papers yet" : "Nothing in this filter"}
            hint={
              active === "all"
                ? "Each cohort sits a paper at the end of quarter one, quarter two and the programme. They open for a fixed window and are marked the moment you hand them in."
                : "Papers you have sat stay listed under My attempts, even before the facilitator releases the result."
            }
          />
        ) : (
          <ul className="space-y-3">
            {visible.map((row, index) => {
              const tone = toneFor(row.kind, index);
              const taken = Boolean(row.attempt);
              const showScore = row.attempt?.percent != null && row.resultsVisible;
              return (
                <li key={row.id}>
                  <Link
                    href={`/portal/assessments/${row.id}`}
                    style={toneStyle(tone)}
                    className="lift tint-card press flex items-center gap-4 p-4 no-underline"
                  >
                    <span className="tint-chip inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-xl px-2 text-[11px] font-bold uppercase tracking-[0.08em]">
                      {row.kind === "final" ? "Final" : row.kind === "quarter_2" ? "Q2" : "Q1"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 truncate text-[13.5px] font-semibold">{row.title}</span>
                        <span className="tint-chip shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                          {STATE_LABEL[row.state] ?? row.state}
                        </span>
                        {row.attempt?.status === "in_progress" && (
                          <span className="tint-solid shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold">
                            Attempt in progress
                          </span>
                        )}
                      </span>
                      <span className="tint-muted mt-1 block truncate text-[11.5px]">
                        {KIND_LABEL[row.kind] ?? "Assessment"} · {row.questionCount} questions ·{" "}
                        {row.totalMarks} marks · {row.durationMinutes} minutes
                      </span>
                      <span className="mt-1 block truncate text-[11.5px] font-semibold">
                        {row.state === "scheduled"
                          ? `Opens ${formatWat(row.openAt, { weekday: "short", day: "numeric", month: "short" })} at ${formatWat(row.openAt, { hour: "2-digit", minute: "2-digit" })} WAT`
                          : `Closes ${formatWat(row.closeAt, { weekday: "short", day: "numeric", month: "short" })} at ${formatWat(row.closeAt, { hour: "2-digit", minute: "2-digit" })} WAT · ${relativeTime(row.closeAt)}`}
                      </span>
                      <span className="tint-muted mt-1 block truncate text-[11.5px]">
                        {showScore
                          ? `You scored ${row.attempt!.percent}% · pass mark ${row.passMark}%`
                          : taken
                            ? row.resultsVisible
                              ? `Answered ${row.attempt!.answered} of ${row.questionCount}`
                              : "Handed in · result held until the release date"
                            : `Pass mark ${row.passMark}% · results released ${formatWat(row.publishResultsAt, { day: "numeric", month: "short" })}+ `}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="rounded-2xl border border-info/35 bg-info-soft px-4 py-3.5 text-[12.5px] leading-relaxed text-heading">
        <b className="font-semibold">How a paper runs.</b> Once you press start, the clock runs for
        {" "}
        {rows[0] ? `${rows[0].durationMinutes} minutes` : "the length shown on the paper"} even if you
        close the tab — reloading brings you back to the same attempt with your answers intact. Nothing
        is held only in your browser: every answer you choose is saved to the server within a second.
      </div>
    </div>
  );
}

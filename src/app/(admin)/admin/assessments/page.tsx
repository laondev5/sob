import Link from "next/link";
import {
  CalendarClock,
  CircleCheck,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Inbox,
  Users,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { EditAssessmentButton, NewAssessmentButton } from "@/components/admin/assessment-sheet";
import { seedFromAssessment } from "@/lib/assessment-draft";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import { listCohorts, resolveCohortId } from "@/lib/services/admin-cohorts";
import { attemptsStartedBy, bankTotals } from "@/lib/services/assessment-admin";
import { collections } from "@/lib/db/collections";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assessments & papers" };

const KIND_LABEL: Record<string, string> = {
  quarter_1: "First assessment",
  quarter_2: "Second assessment",
  final: "Final exam",
};

const STATUS_TONE: Record<string, "success" | "info" | "warn" | "danger" | "neutral" | "gold"> = {
  draft: "neutral",
  scheduled: "info",
  open: "warn",
  closed: "success",
  archived: "danger",
};

const TINT_TONE: Record<string, Tone> = {
  draft: "clay",
  scheduled: "water",
  open: "gold",
  closed: "leaf",
  archived: "berry",
};

const day = (date: Date) => formatWat(date, { day: "numeric", month: "short", year: "numeric" });
const clock = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });

export default async function AdminAssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; view?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;

  const [cohorts, cohortId] = [await listCohorts(20), await resolveCohortId(params.cohort?.trim())];

  const href = (over: Partial<{ cohort: string | null; view: string | null }>) => {
    const next = new URLSearchParams();
    const cohort = over.cohort !== undefined ? over.cohort : cohortId ? String(cohortId) : null;
    const view = over.view !== undefined ? over.view : params.view ?? null;
    if (cohort) next.set("cohort", cohort);
    if (view && view !== "all") next.set("view", view);
    const query = next.toString();
    return query ? `/admin/assessments?${query}` : "/admin/assessments";
  };

  if (!cohortId) {
    return (
      <Empty
        icon={<Users />}
        title="No cohort to write a paper for"
        hint="Papers belong to a cohort. Create the cohort, attach admitted students to it, then build its two quarterly assessments and the final exam here."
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

  const { assessments } = await collections();
  const papers = await assessments
    .find({ cohortId })
    .sort({ openAt: 1 })
    .limit(60)
    .toArray();

  const ids = papers.map((row) => row._id!).filter(Boolean);
  const [totals, started] = await Promise.all([bankTotals(ids), attemptsStartedBy(ids)]);

  const now = new Date();
  const visible =
    params.view === "live"
      ? papers.filter((row) => row.status === "open" && row.openAt <= now && now <= row.closeAt)
      : params.view === "ahead"
        ? papers.filter((row) => row.status !== "archived" && row.closeAt > now)
        : papers;

  const openNow = papers.filter((row) => row.status === "open" && row.openAt <= now && now <= row.closeAt);
  const awaitingBank = papers.filter((row) => (totals.get(String(row._id))?.questions ?? 0) === 0);
  const attemptsTotal = ids.reduce((sum, id) => sum + (started.get(String(id)) ?? 0), 0);
  const selectedCohort = cohorts.find((row) => String(row._id) === String(cohortId)) ?? null;

  return (
    <div className="space-y-5">
      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <Sparkle className="right-[28%] top-5 h-3.5 w-3.5" />
        <div className="relative z-10 max-w-[52ch]">
          <p className="eyebrow">Assessment</p>
          <h1 className="mt-1.5 text-[1.6rem] leading-tight">Assessments &amp; papers</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {selectedCohort
              ? `${selectedCohort.name} · ${selectedCohort.year}. Each paper carries its own window, clock, pass mark and question bank. Marks reach the student portal only on the release date you set.`
              : "Pick a cohort to write its quarterly assessments and final exam."}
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
          label="Papers on file"
          value={papers.length}
          foot={papers.length === 0 ? "Nothing written for this cohort yet" : "Draft through archived, capped at the 60 oldest windows"}
          tone="leaf"
          icon={FileText}
        />
        <Stat
          label="Open right now"
          value={openNow.length}
          foot={
            openNow.length > 0
              ? `Closing soonest ${day(new Date(Math.min(...openNow.map((row) => row.closeAt.getTime()))))} UTC+1`
              : "No student can start a paper at this moment"
          }
          tone={openNow.length > 0 ? "gold" : "clay"}
          icon={ClipboardCheck}
          emphasis={openNow.length > 0}
        />
        <Stat
          label="Banks still empty"
          value={awaitingBank.length}
          foot={
            awaitingBank.length === 0
              ? "Every paper has questions behind it"
              : "A paper with no questions grades everyone at zero — fill the bank before opening it"
          }
          tone={awaitingBank.length > 0 ? "berry" : "moss"}
          icon={Inbox}
        />
        <Stat
          label="Attempts started"
          value={attemptsTotal}
          foot={
            attemptsTotal === 0
              ? "Nobody has sat a paper from this cohort yet"
              : "Includes attempts still in progress — open a paper for its own sheet"
          }
          tone="water"
          icon={GraduationCap}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Papers</CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "all", label: "Everyone" },
              { key: "live", label: "Open now" },
              { key: "ahead", label: "Still running" },
            ].map((chip) => {
              const active = (params.view ?? "all") === chip.key;
              return (
                <Link
                  key={chip.key}
                  href={href({ view: chip.key === "all" ? null : chip.key })}
                  aria-current={active ? "true" : undefined}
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

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="mr-1 shrink-0 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Cohort
            </span>
            {cohorts.map((cohort) => {
              const active = String(cohort._id) === String(cohortId);
              return (
                <Link
                  key={String(cohort._id)}
                  href={href({ cohort: active ? null : String(cohort._id), view: null })}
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
              <Link href="/admin/cohorts/new" className="text-[12px] text-muted-foreground no-underline underline-offset-4 hover:text-heading hover:underline">
                No cohorts yet — create one
              </Link>
            ) : null}
          </div>
          <NewAssessmentButton cohortId={String(cohortId)} />
        </div>

        {papers.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<CalendarClock />}
            title="This cohort has no papers yet"
            hint="Create the first assessment, add its question bank, then move it from draft to scheduled so students can see it coming. The final exam counts double either quarterly paper, so give it the longer window."
          />
        ) : visible.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<ClipboardCheck />}
            title={params.view === "live" ? "No paper is open at this moment" : "Nothing still running"}
            hint={
              params.view === "live"
                ? "Switch back to the full list to see drafts, scheduled windows and closed papers."
                : "Every window on this cohort has passed. The full list keeps them for the record."
            }
            action={
              <Link
                href={href({ view: null })}
                className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
              >
                Show all papers
              </Link>
            }
          />
        ) : (
          <>
            {/* Grid on wide screens, stacked cards from 320px up. */}
            <div className="mt-4 hidden grid-cols-[minmax(0,1.8fr)_7rem_minmax(0,1.2fr)_6.5rem_6rem_minmax(0,9rem)] gap-3 border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>Paper</span>
              <span>Counts for</span>
              <span>Window (UTC+1)</span>
              <span>Bank</span>
              <span>Attempts</span>
              <span>Status</span>
            </div>
            <ul className="mt-3 space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {visible.map((row) => {
                const id = String(row._id);
                const bank = totals.get(id) ?? { questions: 0, marks: 0 };
                const sat = started.get(id) ?? 0;
                const tone = TINT_TONE[row.status] ?? "moss";
                const live = row.status === "open" && row.openAt <= now && now <= row.closeAt;
                return (
                  <li key={id}>
                    <div style={toneStyle(tone)} className="tint-card p-3.5 lg:grid lg:grid-cols-[minmax(0,1.8fr)_7rem_minmax(0,1.2fr)_6.5rem_6rem_minmax(0,9rem)] lg:items-center lg:gap-3 lg:bg-transparent lg:p-2.5">
                      <div className="min-w-0">
                        <Link
                          href={`/admin/assessments/${id}`}
                          className="block min-w-0 text-[13.5px] font-semibold text-heading no-underline hover:underline"
                        >
                          <span className="block truncate">{row.title}</span>
                        </Link>
                        <span className="tint-muted block truncate text-[11.5px]">
                          {row.durationMinutes} min · pass {row.passMark}% · marks out {day(row.publishResultsAt)}
                        </span>
                      </div>
                      <div className="mt-2 lg:mt-0">
                        <span className="tint-chip inline-flex max-w-full min-w-0 items-center truncate rounded-full px-2.5 py-0.5 text-[11.5px] font-bold">
                          {KIND_LABEL[row.kind] ?? row.kind}
                        </span>
                      </div>
                      <div className="tint-muted mt-2 min-w-0 text-[11.5px] leading-snug lg:mt-0">
                        <span className="block truncate">
                          {day(row.openAt)} {clock(row.openAt)} →
                        </span>
                        <span className="block truncate">
                          {day(row.closeAt)} {clock(row.closeAt)}
                        </span>
                      </div>
                      <div className="mt-2 lg:mt-0">
                        <span className="block truncate text-[13px] font-bold tabular-nums text-heading">
                          {bank.questions} Q
                        </span>
                        <span className="tint-muted block truncate text-[11px]">{bank.marks} marks</span>
                      </div>
                      <div className="mt-2 lg:mt-0">
                        <span className="block truncate text-[13px] font-bold tabular-nums text-heading">{sat}</span>
                        <span className="tint-muted block truncate text-[11px]">
                          {sat === 0 ? "none yet" : "started"}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 lg:mt-0">
                        <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{row.status}</Badge>
                        {live ? (
                          <span className="tint-solid inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                            Live
                          </span>
                        ) : null}
                        <EditAssessmentButton seed={seedFromAssessment(row)} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      {awaitingBank.length > 0 ? (
        <Note tone="warn" icon={<Inbox className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />}>
          {awaitingBank.length} paper{awaitingBank.length === 1 ? "" : "s"} on this cohort{" "}
          {awaitingBank.length === 1 ? "has" : "have"} no questions yet. A student who opens an empty bank
          submits nothing and is graded zero — open the paper and fill the bank before changing its
          visibility.
        </Note>
      ) : null}
    </div>
  );
}

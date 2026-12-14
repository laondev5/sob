import Link from "next/link";
import {
  ArrowLeft,
  CalendarClock,
  CircleCheck,
  CircleX,
  ClipboardList,
  ExternalLink,
  FileText,
  Hourglass,
  Inbox,
  ListChecks,
  TriangleExclamationPoint,
  Users,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { EditAssessmentButton } from "@/components/admin/assessment-sheet";
import { seedFromAssessment, rowsFromDocs } from "@/lib/assessment-draft";
import { QuestionBankEditor } from "@/components/admin/assessment-bank";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Meter, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import { listCohorts } from "@/lib/services/admin-cohorts";
import {
  assessmentAdminDetail,
  attemptsWithNames,
  bankForEditor,
} from "@/lib/services/assessment-admin";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Paper detail" };

const KIND_LABEL: Record<string, string> = {
  quarter_1: "First assessment · 20% of the overall",
  quarter_2: "Second assessment · 20% of the overall",
  final: "Final exam · 40% of the overall",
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

const ATTEMPT_TONE: Record<string, "success" | "info" | "warn" | "danger" | "neutral"> = {
  in_progress: "warn",
  submitted: "info",
  graded: "success",
};

const day = (date: Date) => formatWat(date, { day: "numeric", month: "short", year: "numeric" });
const clock = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });

export default async function AdminAssessmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff();
  const { id } = await params;

  const detail = await assessmentAdminDetail(id);
  if (!detail) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/assessments"
          className="press inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          Back to papers
        </Link>
        <Empty
          icon={<FileText />}
          title="That paper is gone"
          hint="It was deleted, or the link came from another environment. The list shows every paper this cohort still has."
        />
      </div>
    );
  }

  const { assessment: row } = detail;
  const paperId = String(row._id);
  const now = new Date();

  const [attempts, bank, cohorts] = await Promise.all([
    attemptsWithNames(paperId),
    bankForEditor(paperId),
    listCohorts(50),
  ]);

  const cohort = cohorts.find((entry) => String(entry._id) === String(row.cohortId)) ?? null;
  const tone = TINT_TONE[row.status] ?? "moss";
  const live = row.status === "open" && row.openAt <= now && now <= row.closeAt;
  /* Mirrors the service rule: a bank may only be rewritten while nobody could be
     sitting the paper, so an open window or any started attempt locks it. */
  const locked = row.status === "open" || row.status === "closed" || detail.attemptsStarted > 0;

  const submitted = attempts.filter((attempt) => attempt.status !== "in_progress");
  const passed = submitted.filter(
    (attempt) => attempt.percent !== null && attempt.percent >= row.passMark,
  );
  const scored = submitted.filter((attempt) => attempt.percent !== null);
  const average =
    scored.length === 0
      ? null
      : Math.round(scored.reduce((sum, attempt) => sum + (attempt.percent ?? 0), 0) / scored.length);
  const best = scored.reduce((max, attempt) => Math.max(max, attempt.percent ?? 0), 0);
  const autoClosed = attempts.filter((attempt) => attempt.autoClosed).length;
  const completion =
    detail.attemptsStarted === 0
      ? 0
      : Math.round((detail.attemptsSubmitted / detail.attemptsStarted) * 100);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Link
          href={cohort ? `/admin/assessments?cohort=${String(row.cohortId)}` : "/admin/assessments"}
          className="press inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          All papers{cohort ? ` · ${cohort.name}` : ""}
        </Link>
        <EditAssessmentButton seed={seedFromAssessment(row)} />
      </div>

      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <div className="relative z-10 min-w-0 max-w-[56ch]">
          <p className="eyebrow">{KIND_LABEL[row.kind] ?? row.kind}</p>
          <h1 className="mt-1.5 break-words text-[1.5rem] leading-tight">{row.title}</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {day(row.openAt)} {clock(row.openAt)} → {day(row.closeAt)} {clock(row.closeAt)} UTC+1 ·{" "}
            {row.durationMinutes} minutes on the clock · pass at {row.passMark}% · marks released{" "}
            {day(row.publishResultsAt)}.{" "}
            {row.shuffle
              ? "Questions are shuffled per student."
              : "Every student sees the same question order."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{row.status}</Badge>
            {live ? (
              <span style={toneStyle("gold")} className="tint-solid inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                Accepting attempts now
              </span>
            ) : null}
            {locked ? (
              <Badge tone="warn">Bank locked</Badge>
            ) : null}
          </div>
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-1/2 hidden h-[140px] w-[140px] -translate-y-1/2 text-chroma-leaf-soft lg:block lg:right-2"
        >
          <Art art="data" />
        </span>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Questions in bank"
          value={detail.questionCount}
          foot={
            detail.questionCount === 0
              ? "Empty — a student who opens this paper scores zero"
              : `${detail.totalMarks} marks across the paper`
          }
          tone={detail.questionCount === 0 ? "berry" : "leaf"}
          icon={ListChecks}
        />
        <Stat
          label="Attempts started"
          value={detail.attemptsStarted}
          foot={
            detail.attemptsStarted === 0
              ? "Nobody has opened this paper"
              : `${detail.attemptsStarted - detail.attemptsSubmitted} still in progress`
          }
          tone="gold"
          icon={Hourglass}
          emphasis={live && detail.attemptsStarted > 0}
        />
        <Stat
          label="Handed in"
          value={detail.attemptsSubmitted}
          foot={`${completion}% of those who started finished${autoClosed > 0 ? ` · ${autoClosed} closed by the clock` : ""}`}
          tone="water"
          icon={CircleCheck}
        />
        <Stat
          label="Average score"
          value={average === null ? "—" : `${average}%`}
          foot={
            average === null
              ? "Nothing graded yet"
              : `${passed.length} of ${submitted.length} at or above the ${row.passMark}% pass mark · best ${best}%`
          }
          tone={average !== null && average >= row.passMark ? "moss" : "clay"}
          icon={ClipboardList}
        />
      </div>

      {detail.questionCount === 0 && row.status !== "draft" ? (
        <Note tone="danger" icon={<TriangleExclamationPoint className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />}>
          This paper is visible to students but its bank is empty. Anyone who starts it answers nothing and is
          graded zero. Set the visibility back to draft until the questions below are saved.
        </Note>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <CardHeader className="mb-3 flex-wrap gap-3">
            <CardTitle>Question bank</CardTitle>
            <span className="text-[11.5px] text-muted-foreground">
              Saving replaces every question on this paper
            </span>
          </CardHeader>
          <QuestionBankEditor
            assessmentId={paperId}
            initial={rowsFromDocs(bank)}
            locked={locked}
          />
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Instructions on the paper</CardTitle>
            </CardHeader>
            <p className="min-w-0 whitespace-pre-line break-words text-[12.5px] leading-relaxed text-fg">
              {row.instructions.trim() || "No instructions were written. Students see a blank brief above the questions."}
            </p>
            <dl className="mt-4 space-y-1.5 border-t border-border-soft pt-3 text-[12px]">
              {[
                ["Window opens", `${day(row.openAt)} · ${clock(row.openAt)} UTC+1`],
                ["Window closes", `${day(row.closeAt)} · ${clock(row.closeAt)} UTC+1`],
                ["Time allowed", `${row.durationMinutes} minutes`],
                ["Pass mark", `${row.passMark}%`],
                ["Marks released", `${day(row.publishResultsAt)} · ${clock(row.publishResultsAt)} UTC+1`],
                ["Created by", row.createdBy],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 truncate text-right font-semibold text-heading">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {detail.attemptsStarted > 0 ? (
            <Card className="p-5">
              <CardHeader className="mb-3">
                <CardTitle>Completion</CardTitle>
              </CardHeader>
              <div style={toneStyle(tone)} className="tint-card rounded-2xl p-3.5">
                <Meter
                  value={completion}
                  label="Handed in"
                  suffix={`· ${detail.attemptsSubmitted} of ${detail.attemptsStarted}`}
                />
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
                An attempt with no submission timestamp whose deadline passed was closed by the clock, not by the
                student. Both count as handed in.
              </p>
            </Card>
          ) : null}

          <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
            <Art art="books" className="h-9 w-9 shrink-0" />
            <p className="min-w-0">
              Marks stay inside this screen until {day(row.publishResultsAt)}. A student sees the paper, its brief
              and their own score on that date — earlier releases have to wait for the results gate on the{" "}
              <Link href="/admin/results" className="font-semibold text-accent-strong hover:underline">
                results
              </Link>{" "}
              screen.
            </p>
          </div>
        </div>
      </div>

      <Card className="p-5">
        <CardHeader className="mb-3 flex-wrap gap-3">
          <CardTitle>Attempts</CardTitle>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-[11.5px] text-muted-foreground">
              {attempts.length === 0
                ? "Nothing recorded"
                : `${attempts.length} attempt${attempts.length === 1 ? "" : "s"} · highest first · newest 200`}
            </span>
            {attempts.length > 0 ? (
              <Link
                href={`/admin/results?cohort=${String(row.cohortId)}&view=watch`}
                className="press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
              >
                See them on the register
                <ExternalLink className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </CardHeader>

        {attempts.length === 0 ? (
          <Empty
            icon={<Inbox />}
            title="No student has sat this paper"
            hint={
              row.openAt > now
                ? `The window opens on ${day(row.openAt)} at ${clock(row.openAt)} UTC+1. Reminders go out automatically one day and one hour before.`
                : "Once the window is open the portal lists the paper and the first attempt appears here the moment someone starts it."
            }
          />
        ) : (
          <>
            {/* Grid on wide screens, stacked cards from 320px up. */}
            <div className="hidden grid-cols-[minmax(0,1.6fr)_5rem_minmax(0,1fr)_6rem_7rem] gap-3 border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>Student</span>
              <span>Score</span>
              <span>Attempt</span>
              <span>Answered</span>
              <span>Portal</span>
            </div>
            <ul className="space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {attempts.map((attempt) => {
                const percent = attempt.percent;
                const verdict =
                  percent === null ? "neutral" : percent >= row.passMark ? "leaf" : "berry";
                return (
                  <li key={attempt.id}>
                    <div
                      style={toneStyle(verdict === "neutral" ? "clay" : verdict)}
                      className="tint-card p-3.5 lg:grid lg:grid-cols-[minmax(0,1.6fr)_5rem_minmax(0,1fr)_6rem_7rem] lg:items-center lg:gap-3 lg:bg-transparent lg:p-2.5"
                    >
                      <div className="min-w-0">
                        <span className="block truncate text-[13.5px] font-semibold text-heading">
                          {attempt.name}
                        </span>
                        <span className="tint-muted block truncate text-[11.5px]">
                          {attempt.regId}
                          {attempt.email ? ` · ${attempt.email}` : ""}
                        </span>
                      </div>
                      <div className="mt-2 lg:mt-0">
                        <span className="block truncate text-[15px] font-bold tabular-nums text-heading">
                          {percent === null ? "—" : `${percent}%`}
                        </span>
                        {percent !== null ? (
                          <span className="tint-muted block truncate text-[11px] tabular-nums">
                            {attempt.marks}/{attempt.maxMarks}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2 min-w-0 lg:mt-0">
                        <Badge tone={ATTEMPT_TONE[attempt.status] ?? "neutral"}>{attempt.status}</Badge>
                        <span className="tint-muted mt-1 block truncate text-[11px]">
                          {attempt.submittedAt
                            ? `in ${relativeTime(attempt.submittedAt)}`
                            : attempt.autoClosed
                              ? "closed by the clock"
                              : `started ${relativeTime(attempt.startedAt)}`}
                        </span>
                      </div>
                      <div className="tint-muted mt-2 text-[12px] tabular-nums lg:mt-0">
                        {attempt.answered} of {detail.questionCount || "—"}
                      </div>
                      <div className="mt-2.5 lg:mt-0">
                        <Link
                          href={`/admin/students/${encodeURIComponent(attempt.userId)}`}
                          className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                        >
                          Open record
                          <ExternalLink className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      {row.status === "scheduled" && row.openAt > now ? (
        <Note tone="info" icon={<CalendarClock className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />}>
          Scheduled and listed to students, but the door stays shut until {day(row.openAt)}{" "}
          {clock(row.openAt)} UTC+1. Fill the bank now — there is no reason for anyone to meet an empty paper.
        </Note>
      ) : null}

      {scored.length > 0 && average !== null && average < row.passMark ? (
        <Note tone="warn" icon={<CircleX className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />}>
          The cohort is averaging {average}% against a {row.passMark}% pass mark. That is usually the paper, not
          the students — read the option distribution once marks are released before assuming the teaching failed.
        </Note>
      ) : null}

      {attempts.length === 0 && !live ? null : (
        <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          Attempt rows are read-only here; corrections belong on the student&rsquo;s record.
        </p>
      )}
    </div>
  );
}

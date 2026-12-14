import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calculator,
  CircleCheck,
  CircleX,
  Clock,
  FileQuestion,
  Hourglass,
  ListChecks,
  LockKeyhole,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { ExamRunner } from "@/components/portal/exam-runner";
import { StartPaperButton } from "@/components/portal/start-paper-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Meter, Note } from "@/components/ui/empty";
import { toneStyle } from "@/components/ui/tint";
import { requireStudent } from "@/lib/session";
import { currentPaper, listAssessmentsForStudent, reviewAttempt } from "@/lib/services/assessments";
import { studentScope } from "@/lib/services/students";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  quarter_1: "Quarter 1 paper",
  quarter_2: "Quarter 2 paper",
  final: "Final examination",
};

const RULE_ICONS = [Clock, ListChecks, ShieldCheck, Hourglass] as const;

export default async function AssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const query = await searchParams;
  const scope = await studentScope(session.user.id);
  if (!scope) notFound();

  const now = new Date();
  const rows = await listAssessmentsForStudent(scope.cohortId, session.user.id, now);
  const row = rows.find((item) => item.id === id);
  if (!row) notFound();

  const paper = await currentPaper({
    cohortId: scope.cohortId,
    userId: session.user.id,
    assessmentId: id,
    now,
  });
  const view = paper.kind === "ok" ? paper.view : null;
  const submitted = view?.attempt.status === "submitted";
  const inProgress = view?.attempt.status === "in_progress";
  const percent = view?.attempt.percent ?? null;
  const passed = percent !== null && percent >= row.passMark;
  const showScore = submitted && row.resultsVisible;
  const review =
    showScore && view
      ? await reviewAttempt({ attemptId: String(view.attempt._id), userId: session.user.id, now })
      : null;
  const fullyRight = review ? review.rows.filter((line) => line.marks > 0 && line.earned === line.marks).length : 0;

  const rules = [
    { icon: Clock, text: `${row.durationMinutes} minutes from the moment you press start.` },
    { icon: ListChecks, text: `${row.questionCount} questions, ${row.totalMarks} marks, one answer each.` },
    { icon: ShieldCheck, text: `Pass mark is ${row.passMark}%. Nothing can be re-opened once handed in.` },
    { icon: Hourglass, text: `Results release ${formatWat(row.publishResultsAt, { day: "numeric", month: "short" })} onward.` },
  ];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
      <div className="min-w-0 space-y-5">
        <Link
          href="/portal/assessments"
          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          All papers
        </Link>

        {inProgress && view ? (
          <ExamRunner
            attemptId={String(view.attempt._id)}
            assessmentId={row.id}
            title={row.title}
            instructions={row.instructions}
            questions={view.questions}
            initialAnswers={view.attempt.answers}
            expiresAtMs={view.expiresAt.getTime()}
            passMark={row.passMark}
          />
        ) : (
          <>
            {query.done === "1" && submitted && (
              <Note tone="success" icon={<CircleCheck className="h-4 w-4" strokeWidth={2} />}>
                Your paper is handed in and recorded. {row.resultsVisible
                  ? "Your result is shown below."
                  : `The score appears here on ${formatWat(row.publishResultsAt, { day: "numeric", month: "short" })} or as soon as the facilitator releases results.`}
              </Note>
            )}

            <section
              className="lift tint-card relative overflow-hidden rounded-[24px] p-5 sm:p-6"
              style={toneStyle(passed ? "leaf" : submitted ? "water" : "gold")}
            >
              <div className="relative z-10 max-w-[46ch]">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] opacity-80">
                  {KIND_LABEL[row.kind] ?? "Assessment"}
                </p>
                <h1 className="mt-2 font-display text-[1.5rem] leading-tight">{row.title}</h1>
                <p className="mt-2 text-[13px] leading-relaxed opacity-90">{row.instructions}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  {showScore ? (
                    <span
                      className={`inline-flex h-12 items-center gap-2 rounded-xl px-4 font-display text-[18px] font-semibold ${
                        passed ? "bg-success text-[#f7f4ea]" : "bg-danger text-[#f7f4ea]"
                      }`}
                    >
                      {passed ? (
                        <CircleCheck className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <CircleX className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                      )}
                      {percent}% · {passed ? "Passed" : "Below the pass mark"}
                    </span>
                  ) : submitted ? (
                    <span className="tint-solid inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold">
                      <Clock className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      Handed in {row.attempt?.submittedAt ? relativeTime(row.attempt.submittedAt) : ""} ·
                      result held
                    </span>
                  ) : row.state === "open" || row.state === "closing" ? (
                    <StartPaperButton
                      assessmentId={row.id}
                      durationMinutes={row.durationMinutes}
                      questionCount={row.questionCount}
                    />
                  ) : (
                    <span className="tint-solid inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold">
                      <LockKeyhole className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      {row.state === "scheduled"
                        ? `Opens ${formatWat(row.openAt, { weekday: "short", day: "numeric", month: "short" })} at ${formatWat(row.openAt, { hour: "2-digit", minute: "2-digit" })} UTC+1`
                        : "This paper is closed"}
                    </span>
                  )}
                  {row.attempt?.status === "in_progress" && (
                    <span className="tint-chip inline-flex h-9 items-center rounded-lg px-3 text-[12px] font-semibold">
                      Attempt already started
                    </span>
                  )}
                </div>
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 top-1/2 hidden h-[180px] w-[180px] -translate-y-1/2 opacity-90 sm:block"
              >
                <Art art={row.kind === "final" ? "certificate" : "data"} />
              </span>
            </section>

            {showScore && (
              <Card className="p-5">
                <CardHeader className="mb-4">
                  <CardTitle>How you did</CardTitle>
                  <Badge tone={passed ? "success" : "danger"}>
                    {view!.attempt.marks}/{view!.attempt.maxMarks} marks
                  </Badge>
                </CardHeader>
                <Meter value={percent ?? 0} label="Paper score" suffix={`vs ${row.passMark}% to pass`} />
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-border bg-surface-2 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Answered
                    </p>
                    <p className="mt-1 text-[15px] font-semibold text-heading">
                      {row.attempt?.answered} of {row.questionCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface-2 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Handed in
                    </p>
                    <p className="mt-1 text-[15px] font-semibold text-heading">
                      {row.attempt?.submittedAt
                        ? formatWat(row.attempt.submittedAt, {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface-2 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Needs
                    </p>
                    <p className="mt-1 text-[15px] font-semibold text-heading">
                      {passed ? "Nothing — recorded" : "Resit or facilitator review"}
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-[12px] text-muted-foreground">
                  {review
                    ? "Every question below shows what you chose beside the correct answer, so you can see exactly where the marks were won and lost."
                    : "The exact answers you chose are not shown yet. They appear here once the facilitator releases results for this paper; if you believe a question was wrong, raise it with the programme office and the bank is reviewed."}
                </p>
              </Card>
            )}

            {review ? (
              <Card className="p-5">
                <CardHeader className="mb-4 flex-wrap gap-3">
                  <CardTitle>Your answers, question by question</CardTitle>
                  <Badge tone={fullyRight === review.rows.length ? "success" : "neutral"}>
                    {fullyRight} of {review.rows.length} fully right · {review.marks}/{review.maxMarks} marks
                  </Badge>
                </CardHeader>
                <ol className="space-y-3">
                  {review.rows.map((line, index) => {
                    const full = line.marks > 0 && line.earned === line.marks;
                    return (
                      <li key={line.id} className="rounded-2xl border border-border bg-surface-2 p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 break-words text-[13px] font-semibold leading-relaxed text-heading">
                            <span className="mr-1.5 text-muted-foreground">{index + 1}.</span>
                            {line.prompt}
                          </p>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                              full
                                ? "bg-success-soft text-success"
                                : line.earned > 0
                                  ? "bg-warning-soft text-warning"
                                  : "bg-danger-soft text-danger"
                            }`}
                          >
                            {line.earned}/{line.marks}
                          </span>
                        </div>
                        {line.type === "mcq" ? (
                          <ul className="mt-2.5 space-y-1">
                            {line.options.map((option, at) => {
                              const correct = at === line.correctOption;
                              const chosen = at === line.given;
                              return (
                                <li
                                  key={at}
                                  className={`flex items-start gap-2 rounded-lg px-2 py-1 text-[12.5px] leading-relaxed ${
                                    correct
                                      ? "bg-success-soft text-heading"
                                      : chosen
                                        ? "bg-danger-soft text-heading"
                                        : "text-muted-foreground"
                                  }`}
                                >
                                  <span className="w-4 shrink-0 font-bold" aria-hidden="true">
                                    {String.fromCharCode(65 + at)}
                                  </span>
                                  <span className="min-w-0 break-words">{option}</span>
                                  {correct ? (
                                    <CircleCheck
                                      className="ml-auto h-3.5 w-3.5 shrink-0 text-success"
                                      strokeWidth={2.4}
                                      aria-label="correct answer"
                                    />
                                  ) : chosen ? (
                                    <CircleX
                                      className="ml-auto h-3.5 w-3.5 shrink-0 text-danger"
                                      strokeWidth={2.4}
                                      aria-label="your answer"
                                    />
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <dl className="mt-2.5 space-y-1 text-[12.5px] leading-relaxed">
                            <div className="flex flex-wrap gap-x-2">
                              <dt className="font-semibold text-muted-foreground">You wrote:</dt>
                              <dd className={`min-w-0 break-words ${full ? "text-success" : "text-danger"}`}>
                                {line.given ?? "— left blank"}
                              </dd>
                            </div>
                            <div className="flex flex-wrap gap-x-2">
                              <dt className="font-semibold text-muted-foreground">Accepted:</dt>
                              <dd className="min-w-0 break-words text-heading">{line.accepted.join(" · ")}</dd>
                            </div>
                          </dl>
                        )}
                        {line.hint ? (
                          <p className="mt-2 border-t border-border-soft pt-2 text-[12px] leading-relaxed text-muted-foreground">
                            {line.hint}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </Card>
            ) : null}

            {!submitted && (
            <Card className="p-5">
              <CardHeader className="mb-4">
                <CardTitle>Before you start</CardTitle>
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
                  <Calculator className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  No notes, no second screen
                </span>
              </CardHeader>
              <ul className="grid gap-3 sm:grid-cols-2">
                {rules.map((rule, index) => {
                  const Icon = RULE_ICONS[index] ?? Clock;
                  return (
                    <li
                      key={rule.text}
                      className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 p-3.5"
                    >
                      <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
                        <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 text-[12.5px] leading-relaxed text-heading">{rule.text}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">
                Your answers save themselves to the server as you choose them, and this device keeps a
                copy too. Closing the tab, losing signal or a dead battery does not wipe an attempt —
                come back to this page and you return to the same paper with the same time left.
              </p>
            </Card>
            )}
          </>
        )}
      </div>

      <aside className="min-w-0 space-y-5">
        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>The window</CardTitle>
          </CardHeader>
          <dl className="space-y-2.5 text-[12.5px]">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Opens</dt>
              <dd className="font-semibold text-heading">
                {formatWat(row.openAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Closes</dt>
              <dd className="font-semibold text-heading">
                {formatWat(row.closeAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Duration</dt>
              <dd className="font-semibold text-heading">{row.durationMinutes} minutes</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Results</dt>
              <dd className="font-semibold text-heading">
                {row.resultsVisible
                  ? "Released"
                  : `On ${formatWat(row.publishResultsAt, { day: "numeric", month: "short" })}`}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[11.5px] text-muted-foreground">
            Starting late still means the clock stops at the same length — begin only when you can sit
            the whole {row.durationMinutes} minutes.
          </p>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Weight in your grade</CardTitle>
          </CardHeader>
          <p className="text-[13px] leading-relaxed text-heading">
            {row.kind === "final"
              ? "The final exam is the heaviest single part of the certificate classification."
              : "Quarterly papers carry equal weight, and the better of the two is not taken — both count."}
          </p>
          <p className="mt-3 inline-flex items-center gap-2 text-[12px] font-semibold text-muted-foreground">
            <Trophy className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            See the full breakdown on Results &amp; record
          </p>
          <Link
            href="/portal/results"
            className="press mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl border border-border text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            Open my record
          </Link>
        </Card>
      </aside>
    </div>
  );
}

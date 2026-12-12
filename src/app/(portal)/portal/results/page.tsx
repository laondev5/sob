import Link from "next/link";
import {
  Award,
  BadgeCheck,
  CircleCheck,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  LockKeyhole,
  ScrollText,
  UserCheck,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Meter, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle } from "@/components/ui/tint";
import { requireStudent } from "@/lib/session";
import { studentAttendance } from "@/lib/services/attendance";
import { listAssessmentsForStudent } from "@/lib/services/assessments";
import { listAssignments } from "@/lib/services/assignments";
import { certificateCard, certificateForStudent } from "@/lib/services/certificates";
import {
  GRADE_BANDS,
  PASS_PERCENT,
  WEIGHTS,
  gradeFor,
  overallOf,
  resultsPublicationGate,
  studentResult,
  type ResultBreakdown,
} from "@/lib/services/results";
import { studentScope } from "@/lib/services/students";
import { formatWat } from "@/lib/utils";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "Results & record" };

const PARTS: Array<{
  key: keyof ResultBreakdown;
  label: string;
  weight: number;
  tone: "leaf" | "gold" | "clay" | "water" | "moss";
}> = [
  { key: "firstAssessment", label: "Quarter 1 paper", weight: WEIGHTS.firstAssessment, tone: "leaf" },
  { key: "secondAssessment", label: "Quarter 2 paper", weight: WEIGHTS.secondAssessment, tone: "gold" },
  { key: "finalExam", label: "Final examination", weight: WEIGHTS.finalExam, tone: "clay" },
  { key: "assignmentAverage", label: "Assignment average", weight: WEIGHTS.assignmentAverage, tone: "water" },
  { key: "attendancePercent", label: "Attendance", weight: WEIGHTS.attendance, tone: "moss" },
];

const AWARD_TONE = {
  Distinction: "leaf",
  "Upper Credit": "gold",
  Credit: "water",
  "Lower Credit": "moss",
  Pass: "clay",
  Fail: "berry",
} as const;

export default async function ResultsPage() {
  const session = await requireStudent();
  const now = new Date();
  const scope = await studentScope(session.user.id);
  if (!scope?.cohort) {
    return (
      <Empty
        icon={<GraduationCap />}
        title="No record yet"
        hint="Your academic record is built from the papers, assignments and attendance of your cohort. Once admissions attach you to a cohort, the components start appearing here."
      />
    );
  }

  const [released, gate, cert] = await Promise.all([
    studentResult(session.user.id),
    resultsPublicationGate(scope.cohortId, now),
    certificateForStudent(session.user.id),
  ]);

  const [papers, assignments, attendance] = await Promise.all([
    listAssessmentsForStudent(scope.cohortId, session.user.id, now),
    listAssignments(scope.cohortId, session.user.id, now),
    studentAttendance(scope.cohortId, session.user.id, now),
  ]);

  const percentOf = (kind: string) => {
    const taken = papers.filter((row) => row.kind === kind && row.attempt?.percent != null);
    if (!taken.length) return null;
    return Math.round(taken.reduce((sum, row) => sum + (row.attempt!.percent ?? 0), 0) / taken.length);
  };
  const marked = assignments.rows.filter((row) => row.submission?.mark != null);
  const satPapers = papers
    .filter((row) => row.attempt && row.attempt.status !== "in_progress")
    .sort((a, b) => (b.attempt!.submittedAt?.getTime() ?? 0) - (a.attempt!.submittedAt?.getTime() ?? 0));
  const assignmentAverage = marked.length
    ? Math.round(
        (marked.reduce((sum, row) => sum + (row.submission!.mark ?? 0), 0) /
          marked.reduce((sum, row) => sum + row.marks, 0)) *
          100,
      )
    : null;

  const running: ResultBreakdown = {
    firstAssessment: percentOf("quarter_1"),
    secondAssessment: percentOf("quarter_2"),
    finalExam: percentOf("final"),
    assignmentAverage,
    attendancePercent: attendance.held > 0 ? attendance.percent : null,
  };
  const known = PARTS.filter((part) => running[part.key] != null);
  const provisional = overallOf(running);
  const band = gradeFor(released?.overall ?? provisional);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
      <div className="min-w-0 space-y-5">
        <section
          className="lift tint-card relative overflow-hidden rounded-[24px] p-5 sm:p-6"
          style={toneStyle(AWARD_TONE[band.award as keyof typeof AWARD_TONE] ?? "gold")}
        >
          <div className="relative z-10 flex flex-wrap items-end gap-6">
            <div>
              <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] opacity-80">
                {released ? "Final record" : "Running record · not yet released"}
              </p>
              <p className="mt-1 font-display text-[2.6rem] leading-none">
                {released ? released.overall : provisional}
                <span className="text-[1.4rem]">%</span>
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                <span className="tint-solid inline-flex h-7 items-center rounded-lg px-2.5 text-[12px]">
                  Grade {released ? released.grade : band.grade}
                </span>
                <span className="opacity-90">{released ? released.award : band.award}</span>
                {(released ? released.passed : provisional >= PASS_PERCENT) ? (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold">
                    <CircleCheck className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                    Above the {PASS_PERCENT}% pass line
                  </span>
                ) : (
                  <span className="text-[12px] font-semibold">
                    Below the {PASS_PERCENT}% pass line
                  </span>
                )}
              </p>
            </div>
            <div className="min-w-0 flex-1 text-[12px] leading-relaxed opacity-90">
              {released
                ? `Released ${formatWat(released.publishedAt, { day: "numeric", month: "short", year: "numeric" })} · ${scope.student.regId}`
                : `Weighted from the ${known.length} of ${PARTS.length} components marked so far. Unmarked components count as zero, so this rises as your work is returned — it is not a prediction of your final grade.`}
            </div>
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 bottom-0 hidden h-[170px] w-[170px] text-[#f7f4ea]/90 sm:block"
          >
            <Art art="certificate" />
          </span>
        </section>

        {!released && (
          <Note
            tone={gate.reached ? "info" : "warn"}
            icon={gate.reached ? <BadgeCheck className="h-4 w-4" strokeWidth={2} /> : <LockKeyhole className="h-4 w-4" strokeWidth={2} />}
          >
            <p className="font-semibold">
              {gate.reached
                ? "Results are released — your record appears the moment the office computes it."
                : `Your official result is held until ${gate.label}.`}
            </p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {gate.reached
                ? "If the date has passed and you still see a running figure, the office has not yet run the final computation for your cohort."
                : "What is on this page is only what you and your facilitators can already see: your own marks, never anybody else's. The confirmed grade, award and certificate arrive together by email."}
            </p>
          </Note>
        )}

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>How the overall is built</CardTitle>
            <Badge tone="neutral">Pass line {PASS_PERCENT}%</Badge>
          </CardHeader>
          <div className="space-y-4">
            {PARTS.map((part) => {
              const value = running[part.key];
              return (
                <div key={part.key}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-[12.5px]">
                    <span className="min-w-0 truncate font-semibold text-heading">
                      {part.label}
                      <span className="ml-2 font-normal text-muted-foreground">
                        weighs {part.weight}%
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-heading">
                      {value === null ? "Not marked" : `${value}%`}
                    </span>
                  </div>
                  <div style={toneStyle(part.tone)}>
                    <Meter value={value ?? 0} suffix={value === null ? "· pending" : undefined} size="sm" />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground">
            A component you have not sat counts as zero rather than dropping out of the average —
            skipping a paper is never better than attempting it.
          </p>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4 flex-wrap gap-3">
            <CardTitle>Your papers, one by one</CardTitle>
            <span className="text-[11.5px] text-muted-foreground">
              Newest first · scores appear once a paper&rsquo;s results are released
            </span>
          </CardHeader>
          {satPapers.length === 0 ? (
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              No paper has been handed in yet. When you sit one, every mark — the score, the pass line
              and the date — appears here beside the question-by-question review.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {satPapers.map((row) => {
                const attempt = row.attempt!;
                const visible = row.resultsVisible && attempt.percent != null;
                const paperPassed = visible && attempt.percent! >= row.passMark;
                return (
                  <li key={row.id}>
                    <Link
                      href={`/portal/assessments/${row.id}`}
                      className="lift flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl border border-border bg-surface-2 px-3.5 py-3 no-underline transition-colors hover:border-accent"
                    >
                      <span className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-surface px-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-heading">
                        {row.kind === "final" ? "Final" : row.kind === "quarter_2" ? "Q2" : "Q1"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                        <span className="block truncate text-[11.5px] text-muted-foreground">
                          Sat{" "}
                          {attempt.submittedAt
                            ? formatWat(attempt.submittedAt, { day: "numeric", month: "short", year: "numeric" })
                            : "—"}{" "}
                          · pass mark {row.passMark}% · {attempt.answered} of {row.questionCount} answered
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[14px] font-bold tabular-nums text-heading">
                          {visible ? `${attempt.percent}%` : "Held"}
                        </span>
                        <span className="block text-[11px] tabular-nums text-muted-foreground">
                          {visible && attempt.marks != null ? `${attempt.marks}/${attempt.maxMarks} marks` : "not released"}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          !visible
                            ? "bg-surface text-muted-foreground"
                            : paperPassed
                              ? "bg-success-soft text-success"
                              : "bg-danger-soft text-danger"
                        }`}
                      >
                        {!visible ? "Awaiting release" : paperPassed ? "Passed" : "Below pass"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4 flex-wrap gap-3">
            <CardTitle>Assignments and feedback</CardTitle>
            <span className="text-[11.5px] text-muted-foreground">Each marked job, with your facilitator&rsquo;s note</span>
          </CardHeader>
          {marked.length === 0 ? (
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              Nothing marked yet. Returned assignments appear here with their score and the feedback
              written on them, and they feed the {WEIGHTS.assignmentAverage}% assignment component of
              your record.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {marked.map((row) => {
                const percent = Math.round(((row.submission!.mark ?? 0) / row.marks) * 100);
                return (
                  <li key={row.id} className="rounded-2xl border border-border bg-surface-2 px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Link
                        href={`/portal/assignments/${row.id}`}
                        className="min-w-0 flex-1 truncate text-[13px] font-semibold text-heading no-underline hover:underline"
                      >
                        {row.title}
                      </Link>
                      <span className="shrink-0 text-[13px] font-bold tabular-nums text-heading">
                        {row.submission!.mark}/{row.marks} · {percent}%
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          percent >= PASS_PERCENT ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
                        }`}
                      >
                        {percent >= PASS_PERCENT ? "At or above pass" : "Below pass"}
                      </span>
                    </div>
                    <p className="mt-1.5 break-words text-[12px] leading-relaxed text-muted-foreground">
                      {row.submission!.feedback
                        ? row.submission!.feedback.length > 240
                          ? `${row.submission!.feedback.slice(0, 240)}…`
                          : row.submission!.feedback
                        : "Marked without a written note."}
                    </p>
                    {row.submission!.gradedAt ? (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Returned {formatWat(row.submission!.gradedAt, { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            label="Papers sat"
            value={papers.filter((row) => row.attempt).length}
            foot={`${papers.length} released to your cohort`}
            tone="leaf"
            icon={ClipboardCheck}
            href="/portal/assessments"
          />
          <Stat
            label="Assignments marked"
            value={marked.length}
            foot={`${assignments.rows.length} set for you`}
            tone="gold"
            icon={FileText}
            href="/portal/assignments"
          />
          <Stat
            label="Attendance"
            value={`${attendance.percent}%`}
            foot={`${attendance.present} present · ${attendance.late} late of ${attendance.held}`}
            tone="water"
            icon={UserCheck}
            href="/portal/attendance"
          />
          <Stat
            label="Certificate"
            value={cert ? cert.serial.split("-").pop() ?? "Issued" : "Pending"}
            foot={cert ? `Issued ${formatWat(cert.issuedAt, { day: "numeric", month: "short" })}` : "Follows your released result"}
            tone="moss"
            icon={Award}
          />
        </div>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Grade bands</CardTitle>
            <span className="text-[11.5px] text-muted-foreground">Programme-wide, same for every cohort</span>
          </CardHeader>
          <ul className="grid gap-2 sm:grid-cols-3">
            {GRADE_BANDS.map((row) => {
              const on = (released?.overall ?? provisional) >= row.min &&
                (released?.overall ?? provisional) < (row.min === 80 ? 101 : GRADE_BANDS[GRADE_BANDS.indexOf(row) - 1]!.min + 1);
              return (
                <li
                  key={row.grade}
                  className={`rounded-2xl border px-3.5 py-3 text-[12.5px] transition-colors ${
                    on ? "border-accent bg-accent-soft" : "border-border bg-surface-2"
                  }`}
                >
                  <p className="font-display text-[15px] font-semibold text-heading">{row.grade}</p>
                  <p className="text-[12px] font-semibold text-muted-foreground">{row.award}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {row.min === 0 ? `Below ${GRADE_BANDS[GRADE_BANDS.length - 2]!.min}%` : `${row.min}% and above`}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <aside className="min-w-0 space-y-5">
        {cert ? (
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Your certificate</CardTitle>
              <Badge tone={cert.status === "revoked" ? "danger" : "success"}>
                {cert.status === "revoked" ? "Withdrawn" : "Issued"}
              </Badge>
            </CardHeader>
            {(() => {
              const card = certificateCard(cert);
              return (
                <>
                  <p className="text-[13px] font-semibold text-heading">{card.holderName}</p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">{card.programme}</p>
                  <p className="mt-3 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Serial
                  </p>
                  <p className="mt-1 rounded-xl bg-surface-2 px-3 py-2 font-mono text-[12.5px] text-heading">
                    {card.serial}
                  </p>
                  {card.award && (
                    <p className="mt-3 text-[12.5px] text-muted-foreground">Award: <b className="text-heading">{card.award}</b></p>
                  )}
                  <Link
                    href={card.verifyHref}
                    className="press mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
                  >
                    <ScrollText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    Public verification page
                  </Link>
                </>
              );
            })()}
          </Card>
        ) : (
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Certificate</CardTitle>
            </CardHeader>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              {released?.certificateEligible
                ? "You meet the academic requirement. Certificates are issued in a batch by the office after results are released, and each one gets a serial anyone can verify."
                : `A certificate follows a released result at or above ${PASS_PERCENT}% with the attendance requirement met. Your record is still in progress.`}
            </p>
            <p className="mt-3 inline-flex items-center gap-2 text-[12px] font-semibold text-muted-foreground">
              <Clock className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              {gate.reached ? "Awaiting the next issue run" : `Earliest release ${gate.label}`}
            </p>
          </Card>
        )}

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Disputing a mark</CardTitle>
          </CardHeader>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            Every change to your record is written to the audit trail, so a correction is traceable. If a
            mark looks wrong, message the programme office with your registration number{" "}
            <b className="text-heading">{scope.student.regId}</b> and the paper or assignment name.
          </p>
          <a
            href={`mailto:${DEFAULT_CONTACT_EMAIL}`}
            className="press mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl bg-accent text-[12.5px] font-semibold text-accent-contrast no-underline"
          >
            Email the programme office
          </a>
        </Card>
      </aside>
    </div>
  );
}

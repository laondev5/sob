import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CircleCheck,
  Clock,
  FileText,
  Hourglass,
  Paperclip,
  SquarePen,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle } from "@/components/ui/tint";
import { SubmissionForm } from "@/components/portal/submission-form";
import { requireStudent } from "@/lib/session";
import { listAssignments } from "@/lib/services/assignments";
import { studentScope } from "@/lib/services/students";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATE_LABEL: Record<string, string> = {
  unopened: "Not open yet",
  open: "Open for submissions",
  due_soon: "Due within three days",
  grace: "Late window",
  closed: "Closed",
  submitted: "Submitted",
  graded: "Marked",
};

export default async function AssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireStudent();
  const { id } = await params;
  const scope = await studentScope(session.user.id);
  if (!scope) notFound();

  const now = new Date();
  const { rows } = await listAssignments(scope.cohortId, session.user.id, now);
  const row = rows.find((item) => item.id === id);
  if (!row) notFound();

  const submission = row.submission;
  const closed = row.state === "closed" || row.state === "unopened";
  const blockedReason =
    row.state === "unopened"
      ? `Submissions open on ${formatWat(row.openAt, { day: "numeric", month: "long" })} at ${formatWat(row.openAt, { hour: "2-digit", minute: "2-digit" })} UTC+1.`
      : row.state === "closed"
        ? "The deadline and the two-day grace window have both passed. If you were ill or offline, write to your facilitator — only they can reopen it."
        : null;
  const paras = row.brief.split(/\n{2,}/).filter(Boolean);

  return (
    <div className="space-y-5">
      <Link
        href="/portal/assignments"
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        All assignments
      </Link>

      <section
        style={toneStyle(row.modulePosition ? "leaf" : "gold")}
        className="lift tint-card rounded-[24px] p-5 sm:p-6"
      >
        <p className="tint-muted text-[11px] font-bold uppercase tracking-[0.14em]">
          {row.moduleTitle ? `Module ${String(row.modulePosition ?? 0).padStart(2, "0")} · ${row.moduleTitle}` : "Programme-wide assignment"}
        </p>
        <h1 className="mt-2 font-display text-[1.45rem] leading-tight sm:text-[1.7rem]">{row.title}</h1>
        <p className="tint-muted mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
          <span>{row.marks} marks</span>
          <span>{row.maxUploads > 0 ? `Up to ${row.maxUploads} files` : "Written answer only"}</span>
          <span>{STATE_LABEL[row.state] ?? row.state}</span>
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Opens"
          value={formatWat(row.openAt, { day: "numeric", month: "short" })}
          foot={formatWat(row.openAt, { hour: "2-digit", minute: "2-digit" })}
          tone="water"
          icon={Hourglass}
        />
        <Stat
          label="Closes"
          value={formatWat(row.dueAt, { day: "numeric", month: "short" })}
          foot={`${relativeTime(row.dueAt)} · ${formatWat(row.dueAt, { hour: "2-digit", minute: "2-digit" })} UTC+1`}
          tone={row.state === "due_soon" || row.state === "grace" ? "clay" : "gold"}
          icon={Clock}
          emphasis
        />
        <Stat
          label="Worth"
          value={row.marks}
          foot="Counts toward the 10% assignment component of your final grade"
          tone="leaf"
          icon={SquarePen}
        />
        <Stat
          label="Your status"
          value={submission ? (submission.mark != null ? `${submission.mark}/${row.marks}` : "In") : "Not in"}
          foot={
            submission
              ? submission.gradedAt
                ? `Marked ${relativeTime(submission.gradedAt)}`
                : `Sent ${relativeTime(submission.submittedAt)}`
              : "Nothing submitted yet"
          }
          tone={submission ? "moss" : "berry"}
          icon={CircleCheck}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>The brief</CardTitle>
            </CardHeader>
            {paras.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                Your facilitator set this assignment without a written brief — the title and the marking
                scheme are the instruction.
              </p>
            ) : (
              <div className="space-y-3 text-[13.5px] leading-relaxed text-foreground">
                {paras.map((para, index) => (
                  <p key={index} className="whitespace-pre-wrap break-words">
                    {para}
                  </p>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>{submission ? "Your submission" : "Write your answer"}</CardTitle>
              {submission && (
                <Badge tone={submission.mark != null ? "success" : "gold"}>
                  {submission.mark != null ? `Marked ${submission.mark}/${row.marks}` : "Awaiting a mark"}
                </Badge>
              )}
            </CardHeader>

            {submission?.feedback && (
              <div className="mb-4">
                <Note tone="success" icon={<CircleCheck className="h-4 w-4" />}>
                  <p className="text-[12px] font-bold uppercase tracking-[0.12em]">Facilitator&apos;s feedback</p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{submission.feedback}</p>
                </Note>
              </div>
            )}

            <SubmissionForm
              assignmentId={row.id}
              maxUploads={row.maxUploads}
              dueAt={row.dueAt.toISOString()}
              canSubmit={!closed}
              blockedReason={blockedReason}
              initialText={submission?.text ?? ""}
              initialUploads={
                submission?.uploads.map((file) => ({
                  key: file.key,
                  filename: file.filename,
                  mime: file.mime,
                  bytes: file.bytes,
                  uploadedAt: file.uploadedAt.toISOString(),
                })) ?? []
              }
              alreadySubmitted={Boolean(submission)}
            />
          </Card>
        </div>

        <aside className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Rules that matter</CardTitle>
            </CardHeader>
            <ul className="space-y-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              <li className="flex gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent-strong" strokeWidth={1.8} aria-hidden="true" />
                <span>Two days after the deadline is still accepted, marked <b className="text-heading">late</b> on your record.</span>
              </li>
              <li className="flex gap-2">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-accent-strong" strokeWidth={1.8} aria-hidden="true" />
                <span>Sending again replaces your previous answer and clears the mark, so add a line to your facilitator if you change it after grading.</span>
              </li>
              <li className="flex gap-2">
                <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-accent-strong" strokeWidth={1.8} aria-hidden="true" />
                <span>Files stay private: only your facilitator and the programme office can open them, through a link that expires in ten minutes.</span>
              </li>
            </ul>
          </Card>

          {submission && submission.uploads.length > 0 && (
            <Card className="p-5">
              <CardHeader className="mb-3">
                <CardTitle>What you sent</CardTitle>
                <span className="text-[11.5px] text-muted-foreground">{submission.wordCount} words</span>
              </CardHeader>
              <ul className="space-y-2">
                {submission.uploads.map((file) => (
                  <li key={file.key} className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
                      <FileText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-heading">{file.filename}</span>
                      <span className="block text-[10.5px] text-muted-foreground">{file.sizeLabel}</span>
                    </span>
                    <a
                      href={file.href}
                      className="press shrink-0 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-heading transition-colors hover:border-accent"
                    >
                      Open
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Submitted at</CardTitle>
            </CardHeader>
            <p className="text-[13px] font-semibold text-heading">
              {submission
                ? `${formatWat(submission.submittedAt, { day: "numeric", month: "long", year: "numeric" })} · ${formatWat(submission.submittedAt, { hour: "2-digit", minute: "2-digit" })} UTC+1`
                : "Not yet"}
            </p>
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              {submission?.status === "late"
                ? "Flagged late — the grace window was in use."
                : submission
                  ? "Marked on time."
                : "Your draft is kept on this device until you send it."}
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}

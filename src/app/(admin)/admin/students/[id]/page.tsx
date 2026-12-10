import { notFound } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CalendarDays,
  CircleCheck,
  CircleExclamationPoint,
  ClipboardList,
  ExternalLink,
  FileText,
  Hourglass,
  IdCard,
  Mail,
  Pencil,
  ScrollText,
  TicketCheck,
  TriangleAlert,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { AttendanceEditor } from "@/components/admin/attendance-editor";
import { PersonDelete } from "@/components/admin/people-delete";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Meter } from "@/components/ui/empty";
import { toneSoft, toneStyle } from "@/components/ui/tint";
import { requireStaff, roleOf } from "@/lib/session";
import { PASS_PERCENT, WEIGHTS, gradeFor } from "@/lib/services/results";
import { studentRecord } from "@/lib/services/roster";
import { signedDownloadUrl } from "@/lib/storage";
import { humanSize } from "@/lib/storage/files";
import { formatWat, initials, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATUS_TONE = {
  active: "success",
  graduated: "gold",
  suspended: "danger",
  withdrawn: "neutral",
} as const;

const MARK_TONE = {
  present: "success",
  late: "warn",
  absent: "danger",
  excused: "neutral",
  unrecorded: "neutral",
} as const;

const SUBMISSION_TONE = {
  submitted: "info",
  late: "warn",
  graded: "success",
  returned: "gold",
} as const;

const ATTEMPT_TONE = {
  in_progress: "warn",
  submitted: "info",
  graded: "success",
} as const;

const dayOf = (date: Date) => formatWat(date, { day: "numeric", month: "short", year: "numeric" });

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireStaff();
  const role = roleOf(session);
  const canEdit = role === "admin" || role === "super_admin";
  const canDelete = role === "super_admin";
  const { id } = await params;

  /* The URL carries a Better Auth userId — an opaque string, never treated as an
     ObjectId anywhere. `studentRecord` scopes every read (submissions, attempts,
     result, certificate, invitation) by that same userId against its own unique
     { userId } index, so a guessed id reads nothing rather than walking into
     someone else's record. Staff pass `requireStaff` above; the lookup itself is
     the scope boundary. */
  const record = await studentRecord(id);
  if (!record) notFound();

  const { student, cohort, attendance, submissions, attempts, result, certificate, application, invitation } =
    record;

  const heldRows = attendance.rows.slice(0, 40).map((row) => ({
    sessionId: row.sessionId,
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    status: row.status === "unrecorded" ? ("unrecorded" as const) : row.status,
    note: row.note,
  }));

  // Inline dispositions so the office reads the certificate in the tab, and a
  // failed signature degrades to "Unavailable" instead of taking the page down.
  const [photoUrl, olevelUrl] = application
    ? await Promise.all([
        application.photo.key
          ? signedDownloadUrl(application.photo.key, application.photo.filename, 600, "inline").catch(() => null)
          : null,
        application.olevel.key
          ? signedDownloadUrl(application.olevel.key, application.olevel.filename, 600, "inline").catch(() => null)
          : null,
      ])
    : [null, null];

  const overallTone =
    result == null ? "water" : result.passed ? (result.overall >= 70 ? "leaf" : "gold") : "clay";

  const identityFacts = [
    { icon: Mail, label: "Email", value: student.email, href: `mailto:${student.email}` },
    {
      icon: IdCard,
      label: "Registration number",
      value: student.regId || "Not issued — a data fault, reissue from admissions",
    },
    { icon: CalendarDays, label: "Admitted", value: `${dayOf(student.admittedAt)} · ${relativeTime(student.admittedAt)}` },
    {
      icon: CalendarDays,
      label: "Cohort",
      value: cohort ? `${cohort.name} · ${cohort.year} (${cohort.status})` : "Unassigned",
    },
    ...(cohort
      ? [
          {
            icon: CalendarDays,
            label: "Programme window",
            value: `${dayOf(cohort.startsAt)} → ${dayOf(cohort.endsAt)}`,
          },
        ]
      : []),
  ];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-5">
        <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
          <Sparkle className="right-[34%] top-5 h-3.5 w-3.5" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/admin/students"
              className="press inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Back to the roster
            </Link>
            {canEdit ? (
              <Link
                href={`/admin/students/${encodeURIComponent(id)}/edit`}
                className="press inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Edit student
              </Link>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {photoUrl ? (
              <span className="inline-flex h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-white ring-2 ring-white/70">
                {/* eslint-disable-next-line @next/next/no-img-element -- ten-minute signed link; an optimizer cache would outlive it */}
                <img
                  src={photoUrl}
                  alt={`Passport photograph for ${student.fullName}`}
                  className="h-full w-full object-cover"
                />
              </span>
            ) : (
              <span style={toneStyle("leaf")} className="tint-card inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[15px] font-bold">
                {initials(student.fullName) || "?"}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="eyebrow">{cohort?.name ?? "No cohort assigned"}</p>
              <h1 className="mt-1 break-words text-[1.5rem] leading-tight">{student.fullName}</h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
                <Badge tone={STATUS_TONE[student.status]}>{student.status}</Badge>
                <span className="min-w-0 truncate font-semibold tracking-[0.04em] text-heading">
                  {student.regId || "reg missing"}
                </span>
                <span className="min-w-0 truncate">{student.email}</span>
              </p>
            </div>
            <span
              aria-hidden="true"
              className="pointer-events-none hidden h-[110px] w-[110px] text-chroma-leaf-soft lg:block"
            >
              <Art art="binocular" />
            </span>
          </div>
        </section>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Identity &amp; admission</CardTitle>
            {application ? (
              <Link
                href={`/admin/applications/${encodeURIComponent(application.id)}`}
                className="text-[12.5px] font-semibold text-accent-strong hover:underline"
              >
                Open the application
              </Link>
            ) : (
              <Badge tone="neutral">No application on file</Badge>
            )}
          </CardHeader>
          <dl className="grid gap-3 sm:grid-cols-2">
            {identityFacts.map((fact) => {
              const Icon = fact.icon;
              return (
                <div key={fact.label} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted-foreground">
                    <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      {fact.label}
                    </dt>
                    <dd className="break-words text-[13px] font-semibold text-heading">
                      {fact.href ? (
                        <a href={fact.href} className="hover:underline">
                          {fact.value}
                        </a>
                      ) : (
                        fact.value
                      )}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>

          {application ? (
            <div className="mt-4 rounded-2xl bg-surface-2 p-4">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Provenance
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-fg">
                Applied {dayOf(application.submittedAt)} under{" "}
                <b className="font-semibold tracking-[0.03em] text-heading">{application.ref}</b>
                <Badge tone={application.status === "admitted" ? "success" : "neutral"}>
                  {application.status.replace(/_/g, " ")}
                </Badge>
                {application.decidedAt ? (
                  <span className="text-muted-foreground">
                    · decided {dayOf(application.decidedAt)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">· no decision date recorded</span>
                )}
              </p>
            </div>
          ) : invitation && !invitation.acceptedAt ? (
            <p className="mt-4 flex items-start gap-2 rounded-2xl border border-warning/35 bg-warning-soft px-4 py-3 text-[12.5px] leading-relaxed text-heading">
              <Hourglass className="mt-px h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              Admitted with {invitation.regId}, but the activation link was never accepted — the
              account predates any portal activity and expires {dayOf(invitation.expiresAt)}.
            </p>
          ) : null}
        </Card>

        {application ? (
          <Card className="p-5">
            <CardHeader className="mb-4">
              <CardTitle>Passport &amp; O&rsquo;Level certificate</CardTitle>
              <Badge tone="neutral">Private · links expire in 10 minutes</Badge>
            </CardHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdmissionDocument
                title="Passport photograph"
                file={application.photo}
                url={photoUrl}
                image
              />
              <AdmissionDocument
                title="O'Level certificate"
                file={application.olevel}
                url={olevelUrl}
              />
            </div>
            <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              These are the files the admission was decided on, copied from application{" "}
              {application.ref}. Compare them before issuing a replacement or correcting a name.
            </p>
          </Card>
        ) : null}

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Attendance log</CardTitle>
            <Badge tone={attendance.percent >= 70 ? "success" : attendance.held === 0 ? "neutral" : "warn"}>
              {attendance.held === 0
                ? "Nothing held"
                : `${attendance.percent}% · ${attendance.present + attendance.late} of ${attendance.held}`}
            </Badge>
          </CardHeader>

          {attendance.held > 0 && (
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <Meter value={attendance.percent} label="Toward the 70% gate" />
              <Meter
                value={Math.round(((attendance.present + attendance.late * 0.5) / Math.max(1, attendance.held)) * 100)}
                label="Credit earned (late counts half)"
              />
            </div>
          )}

          {cohort?._id && heldRows.length > 0 ? (
            <AttendanceEditor
              cohortId={String(cohort._id)}
              userId={student.userId}
              regId={student.regId || ""}
              sessions={heldRows}
            />
          ) : attendance.rows.length > 0 ? (
            <ul className="divide-y divide-border-soft">
              {attendance.rows.slice(0, 40).map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2.5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">
                      {formatWat(row.startsAt, { day: "numeric", month: "short" })} · {row.facilitator}
                    </span>
                  </span>
                  <Badge tone={MARK_TONE[row.status]}>{row.status}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
              No class has been held against this cohort yet, so there is nothing to mark or amend.
            </p>
          )}

          <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            Present {attendance.present} · late {attendance.late} · absent {attendance.absent} ·
            excused {attendance.excused}. An amendment written here replaces the student&rsquo;s own
            check-in and carries your reason into the audit log.
          </p>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Papers &amp; attempts</CardTitle>
            <Badge tone="neutral">{attempts.length} on file</Badge>
          </CardHeader>
          {attempts.length === 0 ? (
            <Empty
              icon={<ClipboardList />}
              title="No assessment attempt yet"
              hint="A row appears the moment this student opens a paper. In-progress attempts show here too, because a half-written exam is exactly what an office is asked about."
              className="border-0 bg-transparent py-6"
            />
          ) : (
            <ul className="space-y-2.5">
              {attempts.map((row, index) => (
                <li
                  key={row.id}
                  style={toneStyle(
                    row.status === "graded" && row.percent != null && row.percent < PASS_PERCENT
                      ? "clay"
                      : row.status === "graded"
                        ? "leaf"
                        : index % 2 === 0
                          ? "water"
                          : "moss",
                  )}
                  className="tint-card press p-3.5"
                >
                  <div className="flex flex-wrap items-start gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{row.assessmentTitle}</p>
                      <p className="tint-muted truncate text-[11.5px]">
                        {row.kind.replace(/_/g, " ")} · started {dayOf(row.startedAt)}
                        {row.submittedAt ? ` · submitted ${dayOf(row.submittedAt)}` : " · not submitted"}
                      </p>
                    </div>
                    <Badge tone={ATTEMPT_TONE[row.status]}>{row.status.replace(/_/g, " ")}</Badge>
                    <span className="shrink-0 text-right">
                      <span className="block text-[13.5px] font-bold">
                        {row.percent != null ? `${row.percent}%` : "—"}
                      </span>
                      {row.marks != null && row.maxMarks != null ? (
                        <span className="block text-[11px] text-[color:var(--tint)] opacity-90">
                          {row.marks}/{row.maxMarks} marks
                        </span>
                      ) : null}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Assignment submissions</CardTitle>
            <Badge tone="neutral">{submissions.length} received</Badge>
          </CardHeader>
          {submissions.length === 0 ? (
            <Empty
              icon={<FileText />}
              title="Nothing handed in yet"
              hint="Submissions land here with their word count and, once a facilitator returns them, the mark and feedback exactly as the student sees it."
              className="border-0 bg-transparent py-6"
            />
          ) : (
            <ul className="space-y-2.5">
              {submissions.map((row, index) => (
                <li
                  key={row.id}
                  style={toneStyle(index % 2 === 0 ? "gold" : "berry")}
                  className="tint-card p-3.5"
                >
                  <div className="flex flex-wrap items-start gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{row.assignmentTitle}</p>
                      <p className="tint-muted truncate text-[11.5px]">
                        Submitted {dayOf(row.submittedAt)} · {row.wordCount.toLocaleString()} words
                      </p>
                    </div>
                    <Badge tone={SUBMISSION_TONE[row.status]}>{row.status}</Badge>
                    <span className="shrink-0 text-[13.5px] font-bold">
                      {row.mark != null ? `${row.mark}` : "Unmarked"}
                    </span>
                  </div>
                  {row.feedback ? (
                    <p className="mt-2 break-words border-t border-[color:var(--tint)]/20 pt-2 text-[12px] leading-relaxed">
                      {row.feedback}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Result &amp; certificate</CardTitle>
            {result ? (
              <Badge tone={result.publishedAt ? "success" : "warn"}>
                {result.publishedAt ? `Grade ${result.grade}` : `Computed · not released (${result.grade})`}
              </Badge>
            ) : (
              <Badge tone="neutral">Not computed yet</Badge>
            )}
          </CardHeader>

          {result ? (
            <>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <p style={toneStyle(overallTone)} className="tint-card inline-flex items-baseline gap-2 rounded-2xl px-4 py-2.5">
                  <b className="font-display text-[1.8rem] leading-none">{result.overall}%</b>
                  <span className="tint-muted text-[12px] font-semibold">overall · {gradeFor(result.overall).award}</span>
                </p>
                <p className="text-[12px] text-muted-foreground">
                  Pass line {PASS_PERCENT}% · weights {WEIGHTS.firstAssessment}/{WEIGHTS.secondAssessment}/
                  {WEIGHTS.finalExam}/{WEIGHTS.assignmentAverage}/{WEIGHTS.attendance}
                </p>
              </div>
              <dl className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ["First assessment", result.parts.firstAssessment, WEIGHTS.firstAssessment],
                    ["Second assessment", result.parts.secondAssessment, WEIGHTS.secondAssessment],
                    ["Final exam", result.parts.finalExam, WEIGHTS.finalExam],
                    ["Assignment average", result.parts.assignmentAverage, WEIGHTS.assignmentAverage],
                    ["Attendance", result.parts.attendancePercent, WEIGHTS.attendance],
                  ] as const
                ).map(([label, value, weight]) => (
                  <div key={label} className="rounded-xl bg-surface-2 px-3.5 py-2.5">
                    <dt className="flex items-baseline justify-between gap-2 text-[12px] text-muted-foreground">
                      <span className="min-w-0 truncate">{label}</span>
                      <span className="shrink-0 text-[11px]">{weight}% weight</span>
                    </dt>
                    <dd className="mt-0.5 text-[14px] font-bold text-heading">
                      {value == null ? "Not sat" : `${value}%`}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[11.5px] text-muted-foreground">
                Released {result.publishedAt ? dayOf(result.publishedAt) : "not released to the student yet"}
                {" · "}
                {result.certificateEligible ? "certificate eligible" : "not certificate eligible"}
              </p>
            </>
          ) : (
            <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
              No computed record exists for this student. Results are built by the cohort compute job
              from graded papers, returned submissions and attendance — run it for this cohort and the
              breakdown appears here.
            </p>
          )}

          <div className="mt-4 border-t border-border pt-4">
            {certificate ? (
              <div style={toneStyle(certificate.status === "issued" ? "gold" : "clay")} className="tint-card p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="tint-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    {certificate.status === "issued" ? (
                      <TicketCheck className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                    ) : (
                      <CircleExclamationPoint className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold">
                      Certificate {certificate.serial}
                    </p>
                    <p className="tint-muted text-[11.5px]">
                      Issued {dayOf(certificate.issuedAt)}
                      {certificate.award ? ` · award ${certificate.award}` : ""}
                    </p>
                  </div>
                  <Badge tone={certificate.status === "issued" ? "success" : "danger"}>
                    {certificate.status}
                  </Badge>
                </div>
                <Link
                  href={certificate.verifyHref}
                  className="press mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                >
                  <Award className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  Open the public verification page
                </Link>
              </div>
            ) : (
              <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted-foreground">
                <ScrollText className="mt-px h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                No certificate issued. Serials are minted per cohort once results are released and the
                student is eligible.
              </p>
            )}
          </div>
        </Card>
      </div>

      <aside className="min-w-0 space-y-5">
        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>What the student sees</CardTitle>
          </CardHeader>
          <ul className="space-y-2">
            {[
              { href: "/portal", label: "Overview", note: "Their dashboard, exactly as rendered" },
              { href: "/portal/calendar", label: "Calendar & online classes", note: "The timetable behind every attendance mark" },
              { href: "/portal/assignments", label: "Assignment desk", note: "Deadlines and returned marks" },
              { href: "/portal/attendance", label: "Attendance", note: "Same figures shown above, student-side" },
              { href: "/portal/results", label: "Results & certificate", note: "Only after the release date passes" },
            ].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="press flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-surface-2 px-3 py-2.5 no-underline transition-colors hover:border-accent"
                >
                  <span className={toneSoft("moss") + " inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"}>
                    <CircleCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold text-heading">{item.label}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{item.note}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            These open the portal as you. A student&rsquo;s own pages are scoped to their session —
            nothing here lets you read a second person&rsquo;s record through a portal link.
          </p>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Data quality flags</CardTitle>
          </CardHeader>
          <ul className="space-y-2 text-[12.5px] leading-relaxed">
            <Flag good={Boolean(student.regId)}>
              {student.regId ? "Registration number present" : "Registration number missing — reissue from the application"}
            </Flag>
            <Flag good={Boolean(cohort)}>
              {cohort ? `Attached to ${cohort.name}` : "No cohort — the student cannot be marked for anything"}
            </Flag>
            <Flag good={Boolean(application)}>
              {application ? `Application ${application.ref} linked` : "No application reference on file"}
            </Flag>
            <Flag good={attendance.held > 0}>
              {attendance.held === 0 ? "No attendance rows — nothing held or settled yet" : `${attendance.held} classes counted`}
            </Flag>
          </ul>
        </Card>

        {canDelete ? (
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Remove this student</CardTitle>
            </CardHeader>
            <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground">
              Deletes the student record, their attendance, submissions, exam attempts, results, enrolments
              and sign-in account. The application stays as the admission record. Refused while a
              certificate exists — revoke it first so public verification cannot vouch for a missing record.
            </p>
            <PersonDelete
              kind="student"
              entityId={id}
              confirmWord={student.fullName}
              title={student.fullName}
              redirectTo="/admin/students"
              consequence="This cannot be undone from the screen. If the student simply left, mark them withdrawn instead — the history stays readable."
            />
          </Card>
        ) : null}
      </aside>
    </div>
  );
}

function AdmissionDocument({
  title,
  file,
  url,
  image = false,
}: {
  title: string;
  file: { filename: string; bytes: number };
  url: string | null;
  image?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-3.5">
      <div className="flex items-start gap-2.5">
        {image && url ? (
          <span className="h-[4.5rem] w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element -- a signed link, not a cacheable asset */}
            <img src={url} alt={`${title} on file`} className="h-full w-full object-cover" />
          </span>
        ) : (
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-chroma-water">
            <FileText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-heading">{title}</p>
          <p className="truncate text-[11.5px] text-muted-foreground" title={file.filename}>
            {file.filename}
          </p>
          <p className="text-[11.5px] text-muted-foreground">{humanSize(file.bytes)}</p>
        </div>
      </div>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          className="press mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-accent text-[12.5px] font-semibold text-accent-contrast"
        >
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Open securely
        </a>
      ) : (
        <span className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-surface text-[12px] font-semibold text-muted-foreground">
          <TriangleAlert className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Link unavailable
        </span>
      )}
    </div>
  );
}

function Flag({ good, children }: { good: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {good ? (
        <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={1.9} aria-hidden="true" />
      ) : (
        <CircleExclamationPoint className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.9} aria-hidden="true" />
      )}
      <span className="min-w-0 break-words text-heading">{children}</span>
    </li>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Archive, ArrowLeft, ExternalLink, ShieldCheck, TriangleAlert, UserPlus } from "lucide-react";
import { AssignStudent } from "@/components/admin/assign-student";
import { CohortArchive } from "@/components/admin/cohort-archive";
import { CohortDelete } from "@/components/admin/cohort-delete";
import { CohortEditor } from "@/components/admin/cohort-editor";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { cohortView, unassignedStudents } from "@/lib/services/admin-cohorts";
import { requireStaff, roleOf } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Cohort" };

const STATUS_TONE = { draft: "neutral", open: "success", active: "info", completed: "gold" } as const;
const WINDOW_COPY = {
  archived: { label: "Archived — out of /apply and every picker", tone: "neutral" },
  never_opens: { label: "Not published — /apply refuses", tone: "neutral" },
  not_started: { label: "Published, window not open yet", tone: "info" },
  open: { label: "Accepting applications now", tone: "success" },
  closed: { label: "Application window has closed", tone: "warn" },
} as const;

const day = (iso: string) => formatWat(new Date(iso), { day: "numeric", month: "long", year: "numeric" });

export default async function CohortDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireStaff();
  const role = roleOf(session);
  const canWrite = role === "admin" || role === "super_admin";
  const isSuper = role === "super_admin";

  const { id } = await params;
  const row = await cohortView(id);
  if (!row) notFound();

  const win = WINDOW_COPY[row.window];
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  /* What a delete takes with it, in words an admin can weigh. Students are asked
     about separately; certificates block a delete outright. */
  const purge: string[] = [];
  const tally = (n: number, one: string, many = `${one}s`) => {
    if (n > 0) purge.push(`${n} ${n === 1 ? one : many}`);
  };
  tally(row.counts.sessions, "class", "classes");
  tally(row.counts.modules, "cohort module");
  tally(row.counts.assignments, "assignment");
  tally(row.counts.assessments, "paper");
  tally(row.counts.results, "result record");
  tally(row.counts.applications, "application");
  tally(row.counts.invitations, "open invitation");

  const unassigned = canWrite && !row.archivedAt ? await unassignedStudents() : [];

  return (
    <div className="mx-auto max-w-[62rem] space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[1.45rem] leading-tight">{row.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
            <Badge tone={STATUS_TONE[row.status]}>{row.status}</Badge>
            <Badge tone={win.tone}>{win.label}</Badge>
            <span className="min-w-0 truncate">Academic year {row.year}</span>
          </p>
        </div>
        <Link
          href="/admin/cohorts"
          className="press md:ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading no-underline hover:border-accent"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          All cohorts
        </Link>
      </div>

      <div className="flex flex-wrap gap-2 text-[12.5px]">
        <Link
          href={`/admin/students?cohort=${row.id}`}
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 font-semibold text-heading no-underline hover:border-accent"
        >
          {plural(row.counts.students, "student")}
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        </Link>
        <Link
          href={`/admin/applications`}
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 font-semibold text-heading no-underline hover:border-accent"
        >
          {plural(row.counts.applications, "application")}
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        </Link>
        <Link
          href="/admin/timetable"
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 font-semibold text-heading no-underline hover:border-accent"
        >
          {plural(row.counts.sessions, "class", "classes")}
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        </Link>
        <Link
          href="/admin/modules"
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 font-semibold text-heading no-underline hover:border-accent"
        >
          {plural(row.counts.modules, "module")}
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        </Link>
        {canWrite ? (
          <Link
            href={`/admin/students/invite?cohort=${row.id}`}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent/60 bg-accent-soft px-3 font-semibold text-accent-strong no-underline hover:border-accent"
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Invite a student
          </Link>
        ) : null}
      </div>

      {row.archivedAt ? (
        <Note tone="info" icon={<Archive className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
          This cohort is <strong>archived</strong> — archived {day(row.archivedAt)}. It is hidden from{" "}
          <code className="font-mono">/apply</code> and every picker, and nothing it holds has been deleted.
          Students, applications, marks and certificates stay readable; restore it below to use it again.
        </Note>
      ) : null}

      {canWrite ? (
        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Dates, window and status</CardTitle>
          </CardHeader>
          <CohortEditor
            initial={{
              id: row.id,
              name: row.name,
              year: row.year,
              status: row.status,
              startsAt: row.startsAt,
              endsAt: row.endsAt,
              regOpenAt: row.regOpenAt,
              regCloseAt: row.regCloseAt,
              idFormat: row.idFormat,
              certSerialFormat: row.certSerialFormat,
            }}
            mode="edit"
            backHref="/admin/cohorts"
            locks={{ idFormat: row.counts.students > 0, name: row.counts.certificates > 0 }}
          />
        </Card>
      ) : (
        <Empty
          icon={<ShieldCheck />}
          title="You are reading this cohort as a reviewer"
          hint="A cohort sets the public application window and the registration numbers every student carries, so only an admin can change one. Everything here is what an applicant will be shown."
        />
      )}

      <Card className="p-5">
        <CardHeader className="mb-3">
          <CardTitle>What this cohort promises</CardTitle>
        </CardHeader>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Summary label="Classes run" value={`${day(row.startsAt)} → ${day(row.endsAt)}`} />
          <Summary
            label="Applications"
            value={
              row.status === "draft"
                ? "Not published — /apply redirects to the programme page"
                : `${day(row.regOpenAt)} 00:00 → ${day(row.regCloseAt)} ${formatWat(new Date(row.regCloseAt), { hour: "2-digit", minute: "2-digit" })} UTC+1`
            }
          />
          <Summary label="Registration ids" value={row.idFormat} mono />
          <Summary label="Certificate serials" value={row.certSerialFormat || `SOB-${row.year}-{seq:3}`} mono />
        </dl>
        <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-snug text-muted-foreground">
          <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true"
          />
          <span className="min-w-0">
            Reads from /apply are the same query as this page: {plural(row.counts.students, "student")} and{" "}
            {plural(row.counts.applications, "application")} reference this cohort in the database.
          </span>
        </p>
      </Card>

      {canWrite ? (
        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>{row.archivedAt ? "Restore this cohort" : "Archive this cohort"}</CardTitle>
          </CardHeader>
          <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
            {row.archivedAt
              ? `It is out of /apply, the active list and every picker, and its status was kept as “${row.status}”. Restoring puts it back exactly as it was — if it is still the newest cohort with status open or active, /apply reads it again.`
              : "Archiving takes the cohort out of /apply, the active list and every picker without deleting anything. Students, applications, marks and certificates stay readable, and the cohort can be restored at any time."}
          </p>
          <CohortArchive id={row.id} name={row.name} archived={Boolean(row.archivedAt)} />
        </Card>
      ) : null}

      {unassigned.length > 0 ? (
        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Place unassigned students</CardTitle>
          </CardHeader>
          <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
            {unassigned.length === 1
              ? "This student lost their cohort when it was deleted."
              : `These ${unassigned.length} students lost their cohort when it was deleted.`}{" "}
            Placing one here mints a new registration number from{" "}
            <b className="font-mono text-[12px]">{row.idFormat}</b>, opens their timetable and emails them.
          </p>
          <ul className="space-y-2">
            {unassigned.map((person) => (
              <li
                key={person.userId}
                className="flex flex-wrap items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-heading">{person.fullName}</span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {person.email} · {person.regId || "no reg number"}
                  </span>
                </span>
                <AssignStudent
                  userId={person.userId}
                  fullName={person.fullName}
                  cohortId={row.id}
                  cohortName={row.name}
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {canWrite ? (
        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Delete permanently</CardTitle>
          </CardHeader>
          {row.counts.certificates > 0 ? (
            <Note
              tone="warn"
              icon={<TriangleAlert className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
            >
              {plural(row.counts.certificates, "certificate")} {row.counts.certificates === 1 ? "was" : "were"}{" "}
              issued under this cohort, and a public verification link may still be in an employer’s hands.
              Certificates are never deleted with a cohort. Archive it instead — it leaves{" "}
              <code className="font-mono">/apply</code> and every picker while every record stays readable.
            </Note>
          ) : isSuper ? (
            <CohortDelete
              id={row.id}
              name={row.name}
              students={row.counts.students}
              purge={purge}
            />
          ) : (
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              {row.counts.students > 0
                ? `This cohort has ${plural(row.counts.students, "student")}. Deleting a cohort that carries people — with them or without them — is reserved for a super admin. Archiving is the reversible move and is available to any admin.`
                : "Nothing has been recorded against this cohort, so it is safe to remove — but only a super admin can delete a cohort, because the dates it carries are the dates strangers were told. Archiving is the reversible move and is available to any admin."}
            </p>
          )}
        </Card>
      ) : null}
    </div>
  );
}

function Summary({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface-2 px-4 py-3">
      <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</dt>
      <dd className={`mt-1 break-words text-[13px] font-semibold text-heading ${mono ? "font-mono text-[12.5px]" : ""}`}>
        {value}
      </dd>
    </div>
  );
}

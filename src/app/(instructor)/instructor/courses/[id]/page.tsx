import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import {
  ArrowLeft,
  CalendarClock,
  CircleExclamationPoint,
  ExternalLink,
  ListChecks,
  Paperclip,
  SquarePen,
  Video,
} from "lucide-react";
import { EditModuleButton } from "@/components/admin/module-editor";
import { DeleteModuleButton } from "@/components/admin/module-delete";
import { ModuleMaterialsPanel, type MaterialRow } from "@/components/admin/module-materials";
import { MeetLinkButton } from "@/components/admin/meet-link";
import { CancelSessionButton } from "@/components/admin/session-cancel";
import {
  EditSessionButton,
  NewClassButton,
  type HostOption,
  type SessionDraft,
} from "@/components/admin/session-editor";
import { SessionRoster, type RosterRowInput } from "@/components/admin/session-roster";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { collections } from "@/lib/db/collections";
import type { ClassSessionDoc } from "@/lib/db/types";
import { sessionRoster } from "@/lib/services/attendance";
import { listCohorts } from "@/lib/services/admin-cohorts";
import { classesAtPosition } from "@/lib/services/instructor";
import { adminModuleDetail, findEditableModule, occupantAtPosition } from "@/lib/services/modules-admin";
import { moduleHeading } from "@/lib/services/modules";
import {
  canManageModule,
  instructorOptions,
  teachingHosts,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching, roleOf } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

const SESSION_TONE: Record<
  "scheduled" | "live" | "completed" | "cancelled",
  "success" | "warn" | "neutral" | "danger" | "info"
> = {
  scheduled: "info",
  live: "warn",
  completed: "success",
  cancelled: "danger",
};

const ASSIGNMENT_TONE: Record<"draft" | "published" | "closed", "neutral" | "success" | "warn"> = {
  draft: "neutral",
  published: "success",
  closed: "warn",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const found = await findEditableModule(id).catch(() => null);
  const module = found?.module;
  return { title: module ? `${module.short || module.title}` : "Course month" };
}

/**
 * The instructor's course page: the same month workspace the admin sees, opened
 * at `/instructor/courses/[id]` and guarded by ownership rather than staff role.
 * A shared-syllabus month has no cohort of its own, so classes are published
 * against a chosen cohort at this month's position — the cohort picker here is
 * exactly that choice.
 */
export default async function InstructorCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ as?: string; cohort?: string; session?: string }>;
}) {
  const session = await requireTeaching();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const scope = await teachingScope(session, query.as);

  const found = await findEditableModule(id).catch(() => null);
  if (!found) notFound();
  const { module } = found;
  if (!canManageModule({ id: session.user.id, role: roleOf(session) }, module)) notFound();

  const fixedCohortId = module.cohortId ? String(module.cohortId) : null;
  const cohorts = await listCohorts(20);
  const cohortParam = query.cohort?.trim() ?? "";
  let selectedCohortId = fixedCohortId;
  if (!selectedCohortId) {
    const match = cohorts.find((row) => String(row._id) === cohortParam);
    const preferred =
      match ?? cohorts.find((row) => row.status === "active" || row.status === "open") ?? cohorts[0];
    selectedCohortId = preferred ? String(preferred._id) : null;
  }
  const cohortOid = selectedCohortId ? new ObjectId(selectedCohortId) : null;
  const selectedCohort = cohorts.find((row) => String(row._id) === selectedCohortId) ?? null;

  const [detail, sessions, instructors, hosts] = await Promise.all([
    adminModuleDetail(cohortOid, module).catch(() => null),
    cohortOid ? classesAtPosition(module.position, cohortOid, 120) : Promise.resolve<ClassSessionDoc[]>([]),
    scope.isStaff ? instructorOptions().catch(() => []) : Promise.resolve([]),
    teachingHosts().catch(() => []),
  ]);

  const selectedId = query.session?.trim() ?? "";
  const selected = sessions.find((row) => String(row._id) === selectedId) ?? null;
  let rosterRows: RosterRowInput[] = [];
  let rosterFound = true;
  if (selected) {
    const roster = await sessionRoster(String(selected._id));
    rosterFound = Boolean(roster.session);
    rosterRows = roster.rows.map((row) => ({
      userId: row.userId,
      regId: row.regId,
      name: row.name,
      email: row.email,
      status: row.status,
      checkInAt: row.checkInAt ? row.checkInAt.toISOString() : null,
      note: row.note,
    }));
  }

  const markedBySession = new Map<string, number>();
  const presentBySession = new Map<string, number>();
  if (sessions.length > 0) {
    const { attendance } = await collections();
    const ids = sessions.map((row) => row._id!).filter(Boolean);
    const rows = await attendance
      .find({ sessionId: { $in: ids } }, { projection: { sessionId: 1, status: 1 } })
      .limit(2000)
      .toArray();
    for (const row of rows) {
      const key = String(row.sessionId);
      markedBySession.set(key, (markedBySession.get(key) ?? 0) + 1);
      if (row.status === "present" || row.status === "late") {
        presentBySession.set(key, (presentBySession.get(key) ?? 0) + 1);
      }
    }
  }

  const materials: MaterialRow[] = (detail?.materials ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    url: row.url,
    uploadKey: row.uploadKey,
    filename: row.filename,
    bytes: row.bytes,
    note: row.note,
    published: row.published,
    href: row.href,
    createdAt: row.createdAt.toISOString(),
  }));
  const assignments = detail?.assignments ?? [];

  const instructorName = module.instructorId
    ? (instructors.find((person) => person.id === module.instructorId)?.name ??
      (module.instructorId === scope.ownerId ? scope.ownerName : null))
    : null;
  const rival = await occupantAtPosition(module.cohortId ?? null, module.position, id);

  const hostOptions: HostOption[] | undefined = scope.isStaff
    ? hosts.map((host) => ({
        id: host.id,
        name: host.name,
        email: host.email,
        role: host.role,
        connected: host.connected,
        googleEmail: host.googleEmail,
      }))
    : undefined;
  const defaultHostId = scope.isStaff
    ? scope.actingAs
      ? scope.ownerId
      : session.user.id
    : undefined;

  const href = (over: { cohort?: string | null; session?: string | null } = {}) => {
    const search = new URLSearchParams();
    const cohort =
      over.cohort !== undefined
        ? over.cohort
        : !fixedCohortId && selectedCohortId
          ? selectedCohortId
          : null;
    if (cohort) search.set("cohort", cohort);
    const sess = over.session !== undefined ? over.session : selectedId;
    if (sess) search.set("session", sess);
    const qs = search.toString();
    return withAs(qs ? `/instructor/courses/${id}?${qs}` : `/instructor/courses/${id}`, scope);
  };

  const draftFor = (row: ClassSessionDoc): SessionDraft => ({
    id: String(row._id),
    cohortId: String(row.cohortId),
    modulePosition: row.modulePosition,
    title: row.title,
    facilitator: row.facilitator,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    createMeet: Boolean(row.meetUrl.trim()),
    meetUrl: row.meetUrl,
    hostUserId: row.hostUserId ?? "",
  });

  const tone = toneFor(id);
  const time = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });
  const now = new Date();
  const backHref = withAs("/instructor/courses", scope);

  return (
    <div className="space-y-5">
      {scope.isStaff ? (
        <ScopeBar scope={scope} instructors={instructors} basePath="/instructor/courses" />
      ) : null}

      <Link
        href={backHref}
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        {scope.overseesAll ? "All courses" : "My courses"}
      </Link>

      {!detail ? (
        <Note
          tone="warn"
          icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
        >
          <p className="min-w-0 break-words">
            The month saved fine, but its classes, assignments and download links could not be read
            right now — storage is answering slowly. Editing below still works; reload in a moment to
            see the attached material.
          </p>
        </Note>
      ) : null}

      <section style={toneStyle(tone)} className="lift tint-card relative overflow-hidden rounded-[24px] p-5 sm:p-6">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-[46ch]">
            <p className="tint-muted text-[11px] font-bold uppercase tracking-[0.14em]">
              {moduleHeading(module)} · position {String(module.position).padStart(2, "0")} of 24
            </p>
            <h1 className="mt-1.5 truncate font-display text-[1.4rem] leading-tight sm:text-[1.6rem]">
              {module.title}
            </h1>
            <p className="tint-muted mt-1.5 line-clamp-3 text-[12.5px] leading-relaxed">{module.summary}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px]">
              <span className="tint-chip truncate rounded-full px-2.5 py-1 font-semibold">
                {module.facilitator}
              </span>
              {module.cohortId ? (
                <span className="tint-chip truncate rounded-full px-2.5 py-1 font-semibold">
                  {selectedCohort?.name ?? "Cohort"}
                </span>
              ) : (
                <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">Shared syllabus</span>
              )}
              <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">
                {sessions.length} class{sessions.length === 1 ? "" : "es"}
              </span>
              <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">
                {materials.filter((row) => row.published).length}/{materials.length} materials live
              </span>
            </div>
          </div>
          <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
            <EditModuleButton
              draft={{
                id,
                cohortId: module.cohortId ? String(module.cohortId) : "",
                position: module.position,
                title: module.title,
                short: module.short,
                summary: module.summary,
                facilitator: module.facilitator,
                icon: module.icon,
                topics: module.topics,
                outcomes: module.outcomes,
                teach: module.teach ?? [],
                activities: module.activities ?? [],
                instructorId: module.instructorId ?? "",
                isAssessment: module.isAssessment,
              }}
              instructorOptions={scope.isStaff ? instructors : undefined}
            />
            <DeleteModuleButton moduleId={id} title={module.title} backHref={backHref} />
          </div>
        </div>
      </section>

      {module.cohortId ? null : (
        <Note
          tone="info"
          icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
        >
          <p className="min-w-0 break-words">
            This month belongs to the shared syllabus and applies to every cohort that has not written
            its own copy. Edits here reach all of them at once, and classes you schedule are attached to
            the cohort chosen under “Classes at this position”.
          </p>
        </Note>
      )}

      {rival ? (
        <Note
          tone="danger"
          icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
        >
          <p className="min-w-0 break-words">
            Position {module.position} is also claimed by “{rival.title}”. One of the two must move before
            either saves cleanly — the database blocks the duplicate either way.
          </p>
        </Note>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Materials</CardTitle>
              <Badge tone={materials.some((row) => row.published) ? "success" : "neutral"}>
                {materials.filter((row) => row.published).length} visible
              </Badge>
            </CardHeader>
            <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground">
              Files live in the private bucket. A student never receives the raw key — each download is a
              signed link that expires five minutes after this page renders, so a forwarded URL dies on its
              own and an expired one is regenerated by reloading. External links skip the bucket entirely.
              Unpublished material stays invisible on the portal.
            </p>
            <ModuleMaterialsPanel moduleId={id} rows={materials} locked={null} />
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Classes at this position</CardTitle>
              <Link
                href={withAs("/instructor/calendar", scope)}
                className="text-[12.5px] font-semibold text-accent-strong hover:underline"
              >
                Open calendar
              </Link>
            </CardHeader>

            {fixedCohortId ? (
              <p className="mb-3 text-[12px] text-muted-foreground">
                Showing classes for{" "}
                <span className="font-semibold text-heading">{selectedCohort?.name ?? "this cohort"}</span>.
                A class survives only while it matches this month — move it in the editor if it belongs
                elsewhere.
              </p>
            ) : cohorts.length === 0 ? (
              <Note tone="warn">
                <p className="min-w-0 break-words">
                  A class belongs to a cohort, and no cohort exists yet.{" "}
                  {scope.isStaff
                    ? "Create one from the admin cohorts screen, then come back here to schedule this month's classes."
                    : "The programme office creates cohorts before any class is scheduled — once one exists, its classes for this month appear here."}
                </p>
              </Note>
            ) : (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Cohort
                </span>
                {cohorts.map((cohort) => {
                  const active = String(cohort._id) === selectedCohortId;
                  return (
                    <Link
                      key={String(cohort._id)}
                      href={href({ cohort: active ? selectedCohortId : String(cohort._id), session: null })}
                      aria-current={active ? "true" : undefined}
                      className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold no-underline transition-colors ${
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
              </div>
            )}

            {selectedCohortId && sessions.length === 0 ? (
              <Empty
                icon={<CalendarClock />}
                title="No class scheduled — students cannot see this month yet"
                hint="The portal lists a month by the classes attached to its position. Publish one here and it reaches every enrolled student's calendar straight away, with reminders three days, one day and one hour before."
                action={
                  <NewClassButton
                    cohortId={selectedCohortId}
                    nextPosition={module.position}
                    hostOptions={hostOptions}
                    defaultHostId={defaultHostId}
                    defaultFacilitator={scope.ownerName}
                  />
                }
              />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2.5">
                  <p className="text-[12px] text-muted-foreground">
                    {sessions.length} {sessions.length === 1 ? "class" : "classes"} at this position
                  </p>
                  {selectedCohortId ? (
                    <NewClassButton
                      cohortId={selectedCohortId}
                      nextPosition={module.position}
                      hostOptions={hostOptions}
                      defaultHostId={defaultHostId}
                      defaultFacilitator={scope.ownerName}
                    />
                  ) : null}
                </div>

                <ul className="space-y-2.5">
                  {sessions.map((row) => {
                    const sid = String(row._id);
                    const open = selectedId === sid;
                    const marked = markedBySession.get(sid) ?? 0;
                    const present = presentBySession.get(sid) ?? 0;
                    const rowTone =
                      row.status === "cancelled"
                        ? "clay"
                        : row.status === "live"
                          ? "berry"
                          : row.startsAt > now
                            ? "leaf"
                            : "moss";
                    return (
                      <li key={sid}>
                        <div style={toneStyle(rowTone)} className="tint-card p-3.5">
                          <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5">
                            <div className="min-w-0 flex-1 basis-[12rem]">
                              <Link
                                href={href({ session: open ? null : sid })}
                                scroll={false}
                                aria-expanded={open}
                                aria-controls={`roster-${sid}`}
                                className="block min-w-0 no-underline"
                              >
                                <span className="block truncate text-[13.5px] font-semibold text-heading">
                                  {row.title}
                                </span>
                                <span className="tint-muted block truncate text-[11.5px]">
                                  {row.facilitator} ·{" "}
                                  {formatWat(row.startsAt, {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                  })}{" "}
                                  {time(row.startsAt)}–{time(row.endsAt)} UTC+1
                                </span>
                              </Link>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <Badge tone={SESSION_TONE[row.status]}>{row.status}</Badge>
                              {row.meetUrl.trim() ? (
                                <a
                                  href={row.meetUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="press inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11.5px] font-semibold text-heading no-underline transition-colors hover:border-accent"
                                >
                                  <Video className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                                  Meet
                                  <ExternalLink className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                                </a>
                              ) : row.status !== "cancelled" ? (
                                <MeetLinkButton
                                  sessionId={sid}
                                  title={row.title}
                                  hasRoom={Boolean(row.meetEventId?.trim())}
                                  hostUserId={scope.actingAs ? scope.ownerId : undefined}
                                />
                              ) : null}
                              <span className="tint-muted inline-flex h-8 items-center gap-1 rounded-lg px-1 text-[11.5px] font-semibold">
                                <ListChecks className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                                {marked} marked{present > 0 ? ` · ${present} in` : ""}
                              </span>
                            </div>
                          </div>

                          {open ? (
                            <div id={`roster-${sid}`} className="mt-3.5 border-t border-[color:var(--tint)]/20 pt-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <p className="min-w-0 text-[12px] font-semibold text-heading">
                                  Attendance sheet
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <EditSessionButton
                                    draft={draftFor(row)}
                                    hostOptions={hostOptions}
                                    defaultHostId={defaultHostId}
                                  />
                                  {row.status !== "cancelled" && row.status !== "completed" ? (
                                    <MeetLinkButton
                                      sessionId={sid}
                                      title={row.title}
                                      hasRoom={Boolean(row.meetEventId?.trim())}
                                      hostUserId={scope.actingAs ? scope.ownerId : undefined}
                                    />
                                  ) : null}
                                  {row.status !== "cancelled" ? (
                                    <CancelSessionButton sessionId={sid} title={row.title} />
                                  ) : null}
                                </div>
                              </div>
                              <div className="mt-2">
                                {rosterFound || !selectedId ? (
                                  <SessionRoster
                                    cohortId={String(row.cohortId)}
                                    sessionId={sid}
                                    rows={rosterRows}
                                  />
                                ) : (
                                  <Note tone="warn">
                                    That class was deleted since the link was opened — reload the page to
                                    see the current list.
                                  </Note>
                                )}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Card>
        </div>

        <aside className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Facilitator guide</CardTitle>
            </CardHeader>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {instructorName
                ? `Assigned to ${instructorName}.`
                : "No instructor account assigned — the programme office edits this month."}
            </p>
            {(module.teach ?? []).length === 0 && (module.activities ?? []).length === 0 ? (
              <p className="mt-3 text-[12.5px] text-muted-foreground">
                Nothing written yet. These notes are visible to the teacher, not to students.
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                {(module.teach ?? []).length > 0 ? (
                  <div>
                    <p className="eyebrow mb-1.5">What you teach ({(module.teach ?? []).length})</p>
                    <ul className="space-y-1">
                      {(module.teach ?? []).map((line) => (
                        <li key={line} className="break-words text-[12px] leading-snug text-muted-foreground">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {(module.activities ?? []).length > 0 ? (
                  <div>
                    <p className="eyebrow mb-1.5">Applied activity ({(module.activities ?? []).length})</p>
                    <ul className="space-y-1">
                      {(module.activities ?? []).map((line) => (
                        <li key={line} className="break-words text-[12px] leading-snug text-muted-foreground">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Topics &amp; outcomes</CardTitle>
            </CardHeader>
            {module.topics.length === 0 && module.outcomes.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">
                Nothing written yet. Both appear verbatim on the student’s module page.
              </p>
            ) : (
              <div className="space-y-4">
                {module.topics.length > 0 ? (
                  <div>
                    <p className="eyebrow mb-1.5">Topics ({module.topics.length})</p>
                    <ul className="space-y-1">
                      {module.topics.map((topic) => (
                        <li key={topic} className="break-words text-[12px] leading-snug text-muted-foreground">
                          {topic}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {module.outcomes.length > 0 ? (
                  <div>
                    <p className="eyebrow mb-1.5">Outcomes ({module.outcomes.length})</p>
                    <ul className="space-y-1">
                      {module.outcomes.map((outcome) => (
                        <li key={outcome} className="break-words text-[12px] leading-snug text-muted-foreground">
                          {outcome}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Assignments</CardTitle>
              <Badge tone="neutral">{assignments.length}</Badge>
            </CardHeader>
            {assignments.length === 0 ? (
              <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                <SquarePen className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                Nothing set against this month yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {assignments.map((assignment) => (
                  <li
                    key={assignment.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3 py-2.5"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-semibold text-heading">
                        {assignment.title}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        Due {formatWat(assignment.dueAt, { day: "numeric", month: "short" })} ·{" "}
                        {assignment.marks} marks
                      </span>
                    </span>
                    <Badge tone={ASSIGNMENT_TONE[assignment.status]}>{assignment.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
              <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              Assignments are authored from the assessments area; this list is read-only context for the
              month.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}

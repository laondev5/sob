import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CircleCheck,
  Clock,
  FileText,
  Paperclip,
  Video,
} from "lucide-react";
import { Art, artKey } from "@/components/illustration";
import {
  ATTENDANCE_LABEL,
  ATTENDANCE_TONE,
} from "@/components/portal/attendance-labels";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Reveal } from "@/components/ui/motion";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { requireStudent } from "@/lib/session";
import { moduleDetail, moduleHeading, moduleProgress } from "@/lib/services/modules";
import { studentAttendance } from "@/lib/services/attendance";
import { studentScope } from "@/lib/services/students";
import { cn, formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ModulePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireStudent();
  const { id } = await params;
  const scope = await studentScope(session.user.id);
  if (!scope) notFound();

  const now = new Date();
  const [detail, progress, attendance] = await Promise.all([
    moduleDetail(scope.cohortId, id),
    moduleProgress(scope.cohortId, session.user.id, now),
    studentAttendance(scope.cohortId, session.user.id, now),
  ]);
  if (!detail) notFound();

  const row = progress.find((item) => item.id === id);
  const tone = toneFor(id);
  const statusBySession = new Map(attendance.rows.map((item) => [item.sessionId, item.status]));
  const held = detail.classes.filter((item) => item.endsAt <= now);
  const ahead = detail.classes.filter((item) => item.endsAt > now);
  const time = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-5">
      <Link
        href="/portal/modules"
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        All modules
      </Link>

      <section
        style={toneStyle(tone)}
        className="lift tint-card relative overflow-hidden rounded-[24px] p-5 sm:p-6"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-3 top-1/2 hidden h-[150px] w-[150px] -translate-y-1/2 opacity-[0.16] sm:block lg:right-6 lg:h-[180px] lg:w-[180px]"
        >
          <Art art={artKey(detail.module.icon, "live")} />
        </span>
        <div className="relative z-10 max-w-[52ch]">
          <p className="tint-muted text-[11px] font-bold uppercase tracking-[0.14em]">
            {moduleHeading(detail.module)} · {scope.cohort?.name ?? "Your cohort"}
          </p>
          <h1 className="mt-2 font-display text-[1.5rem] leading-tight sm:text-[1.75rem]">
            {detail.module.title}
          </h1>
          <p className="tint-muted mt-2 text-[13px] leading-relaxed">{detail.module.summary}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">{detail.module.facilitator}</span>
            <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">
              {held.length}/{detail.classes.length || 0} classes held
            </span>
            <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">
              {row ? `${row.progress}% complete` : "No progress yet"}
            </span>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Online classes</CardTitle>
              <Badge tone="neutral">{detail.classes.length} on the timetable</Badge>
            </CardHeader>

            {detail.classes.length === 0 ? (
              <Empty
                icon={<Video />}
                title="No class scheduled for this module"
                hint="The programme office publishes the timetable a term ahead. As soon as a class is attached to this module it appears here with its Meet link."
              />
            ) : (
              <ul className="divide-y divide-border-soft">
                {[...ahead, ...held].map((item, index) => {
                  const status = statusBySession.get(String(item._id)) ?? "unrecorded";
                  const past = item.endsAt <= now;
                  return (
                    <li
                      key={String(item._id)}
                      className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <span
                        className="tint-chip inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold"
                        style={toneStyle(toneFor(String(item.modulePosition), index))}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-heading">
                          {item.title}
                        </span>
                        <span className="block truncate text-[11.5px] text-muted-foreground">
                          {formatWat(item.startsAt, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                          {time(item.startsAt)}–{time(item.endsAt)} UTC+1 · {item.facilitator}
                        </span>
                      </span>
                      <span className="shrink-0">
                        {past ? (
                          <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>
                        ) : (
                          <Badge tone="gold">Upcoming</Badge>
                        )}
                      </span>
                      {item.meetUrl && (
                        <a
                          href={item.meetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-semibold text-accent-contrast no-underline"
                        >
                          {past ? "Replay" : "Join"}
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {row?.nextClassAt && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-[12px] text-muted-foreground">
                <Clock className="h-4 w-4 shrink-0 text-accent-strong" strokeWidth={1.8} aria-hidden="true" />
                <span className="min-w-0">
                  Next class{" "}
                  <b className="text-heading">
                    {formatWat(row.nextClassAt, { weekday: "long", day: "numeric", month: "long" })} at{" "}
                    {time(row.nextClassAt)} UTC+1
                  </b>{" "}
                  — check-in opens fifteen minutes before.
                </span>
              </p>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Materials</CardTitle>
              <Link
                href="/portal/modules"
                className="text-[12.5px] font-semibold text-accent-strong hover:underline"
              >
                {detail.materials.length} published
              </Link>
            </CardHeader>
            {detail.materials.length === 0 ? (
              <Empty
                icon={<Paperclip />}
                title="Nothing to read yet"
                hint="Slides, reading lists and schemes of work published for this module land here. A download link is signed and expires in ten minutes, so open it when you are ready to read."
              />
            ) : (
              <ul className="grid gap-2.5 md:grid-cols-2">
                {detail.materials.map((material, index) => (
                  <Reveal key={material.id} delay={index * 0.03}>
                    <a
                      href={material.href}
                      target={material.isExternal ? "_blank" : undefined}
                      rel={material.isExternal ? "noopener noreferrer" : undefined}
                      className="press flex items-start gap-3 rounded-2xl border border-border bg-surface-2 p-3.5 transition-colors hover:border-accent no-underline"
                    >
                      <span
                        className={cn(
                          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          material.kind === "link" ? "bg-info-soft text-info" : "bg-accent-soft text-accent-strong",
                        )}
                        aria-hidden="true"
                      >
                        {material.kind === "link" ? (
                          <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                        ) : (
                          <FileText className="h-4 w-4" strokeWidth={2} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-heading">
                          {material.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                          {material.filename ?? "External link"}
                          {material.bytes ? ` · ${(material.bytes / 1024 / 1024).toFixed(1)} MB` : ""}
                          {material.note ? ` · ${material.note}` : ""}
                        </span>
                      </span>
                    </a>
                  </Reveal>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>What you should be able to do</CardTitle>
            </CardHeader>
            {detail.module.outcomes.length === 0 && detail.module.topics.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">
                The outcomes for this module are still being written by the facilitator.
              </p>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {detail.module.topics.length > 0 && (
                  <div>
                    <p className="eyebrow mb-2">Topics covered</p>
                    <ul className="space-y-1.5">
                      {detail.module.topics.map((topic) => (
                        <li key={topic} className="flex gap-2 text-[12.5px] leading-relaxed text-muted-foreground">
                          <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-strong" strokeWidth={2} aria-hidden="true" />
                          <span className="min-w-0">{topic}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {detail.module.outcomes.length > 0 && (
                  <div>
                    <p className="eyebrow mb-2">Learning outcomes</p>
                    <ul className="space-y-1.5">
                      {detail.module.outcomes.map((outcome) => (
                        <li key={outcome} className="flex gap-2 text-[12.5px] leading-relaxed text-muted-foreground">
                          <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
                          <span className="min-w-0">{outcome}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        <aside className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Assessments</CardTitle>
            </CardHeader>
            {detail.assignments.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">
                No assignment is attached to this module yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {detail.assignments.map((assignment) => (
                  <li key={assignment.id}>
                    <Link
                      href={`/portal/assignments/${assignment.id}`}
                      className="press flex items-start justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3 py-2.5 hover:border-accent"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold text-heading">
                          {assignment.title}
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          Due {formatWat(assignment.dueAt, { day: "numeric", month: "short" })} · {assignment.marks} marks
                        </span>
                      </span>
                      <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href="/portal/assignments"
              className="mt-3 inline-flex h-9 items-center text-[12.5px] font-semibold text-accent-strong hover:underline"
            >
              Open the assignment desk
            </Link>
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Attendance</CardTitle>
              <Link href="/portal/attendance" className="text-[12.5px] font-semibold text-accent-strong hover:underline">
                All
              </Link>
            </CardHeader>
            {held.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">
                Nothing has been held yet, so there is no attendance for this module.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {held.slice(0, 6).map((item) => {
                  const status = statusBySession.get(String(item._id)) ?? "unrecorded";
                  return (
                    <li key={String(item._id)} className="flex items-center gap-2.5">
                      <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                        {formatWat(item.startsAt, { day: "numeric", month: "short" })} · {item.title}
                      </span>
                      <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}

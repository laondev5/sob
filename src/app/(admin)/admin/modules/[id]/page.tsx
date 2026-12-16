import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, CircleExclamationPoint, Paperclip, SquarePen } from "lucide-react";
import { EditModuleButton } from "@/components/admin/module-editor";
import { DeleteModuleButton } from "@/components/admin/module-delete";
import { ModuleMaterialsPanel } from "@/components/admin/module-materials";
import type { MaterialRow } from "@/components/admin/module-materials";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import {
  SHARED_SCOPE,
  adminModuleDetail,
  findEditableModule,
  occupantAtPosition,
  pickCohort,
  scopeObjectId,
} from "@/lib/services/modules-admin";
import { instructorOptions } from "@/lib/services/teaching";
import { moduleHeading } from "@/lib/services/modules";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CLASS_TONE: Record<"scheduled" | "live" | "completed" | "cancelled", "info" | "success" | "neutral" | "danger"> = {
  scheduled: "info",
  live: "success",
  completed: "neutral",
  cancelled: "danger",
};

/**
 * The detail page is a Server Component, so its title cannot know which module it
 * renders. `generateMetadata` runs the same lookup as the page and gives the tab
 * the month's own name; an unknown id gets the generic label, since the page
 * itself will answer that request with a 404.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const found = await findEditableModule(id).catch(() => null);
  const module = found?.module;
  return { title: module ? `${module.short || module.title}` : "Module" };
}

const ASSIGNMENT_TONE: Record<"draft" | "published" | "closed", "neutral" | "success" | "warn"> = {
  draft: "neutral",
  published: "success",
  closed: "warn",
};

export default async function AdminModuleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cohort?: string }>;
}) {
  await requireStaff();
  const [{ id }, query] = await Promise.all([params, searchParams]);

  /* The cohort scopes the read. A shared-syllabus month has no cohort of its own:
     when a cohort is picked we show its classes, and in the shared view we show
     every cohort running the month. */
  const cohortParam = query.cohort?.trim() ?? "";
  const picked = await pickCohort(cohortParam || undefined);
  const cohortOid = scopeObjectId(picked);

  const found = await findEditableModule(id).catch(() => null);
  if (!found) notFound();
  const { module } = found;

  const scopeOid = module.cohortId ?? cohortOid;

  /* Material rows carry server-minted signed links. If storage refuses, the reads
     degrade to empty lists — which every panel below already renders as a named
     empty state — rather than turning a real module into an error page. */
  const [detail, instructors] = await Promise.all([
    adminModuleDetail(scopeOid, module).catch(() => null),
    instructorOptions().catch(() => []),
  ]);
  const classes = detail?.classes ?? [];
  const assignments = detail?.assignments ?? [];
  const instructorName = module.instructorId
    ? (instructors.find((person) => person.id === module.instructorId)?.name ?? null)
    : null;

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

  const rival = await occupantAtPosition(module.cohortId ?? null, module.position, id);

  const tone = toneFor(id);
  const time = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });
  const now = new Date();

  const backHref = cohortParam
    ? `/admin/modules?cohort=${encodeURIComponent(picked.id)}`
    : module.cohortId
      ? `/admin/modules?cohort=${String(module.cohortId)}`
      : picked.shared && !picked.all
        ? `/admin/modules?cohort=${SHARED_SCOPE}`
        : "/admin/modules";

  return (
    <div className="space-y-5">
      <Link
        href={backHref}
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        All modules
      </Link>

      {!detail ? (
        <Note
          tone="warn"
          icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
        >
          <p className="min-w-0 break-words">
            The month saved fine, but its classes, assignments and download links could not be read right
            now — storage is answering slowly. Editing below still works; reload in a moment to see the
            attached material.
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
              {module.cohortId ? null : (
                <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">Shared syllabus</span>
              )}
              <span className="tint-chip rounded-full px-2.5 py-1 font-semibold">
                {classes.length} class{classes.length === 1 ? "" : "es"}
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
              instructorOptions={instructors}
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
            This month belongs to the shared syllabus and applies to every cohort that has not written its
            own copy. Edits here reach all of them at once.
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
                href="/admin/timetable"
                className="text-[12.5px] font-semibold text-accent-strong hover:underline"
              >
                Timetable
              </Link>
            </CardHeader>
            {classes.length === 0 ? (
              <Empty
                icon={<CalendarClock />}
                title="No class scheduled — students cannot see this month"
                hint="The portal lists a module by the classes attached to its position. Until the timetable has one here, everything written above stays invisible to students."
              />
            ) : (
              <ul className="divide-y divide-border-soft">
                {classes.slice(0, 12).map((item, index) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span
                      style={toneStyle(toneFor(item.id, index))}
                      className="tint-chip inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums"
                    >
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-heading">
                        {item.title}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted-foreground">
                        {formatWat(item.startsAt, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                        {time(item.startsAt)}–{time(item.endsAt)} UTC+1 · {item.facilitator}
                      </span>
                    </span>
                    <Badge tone={CLASS_TONE[item.status]}>
                      {item.startsAt <= now && item.status === "scheduled" ? "past" : item.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            {classes.length > 12 ? (
              <p className="mt-3 text-[11.5px] text-muted-foreground">
                Showing the first 12 of {classes.length}.
              </p>
            ) : null}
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

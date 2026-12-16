import Link from "next/link";
import { BookOpen, CalendarClock, Plus, Paperclip } from "lucide-react";
import { ModuleGrid } from "@/components/admin/modules-shared";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import type { AdminModuleRow, AdminModulesSummary } from "@/lib/services/modules-admin";
import { instructorCourses } from "@/lib/services/instructor";
import {
  instructorOptions,
  teachingScope,
  withAs,
} from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "My courses" };

export default async function InstructorCoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string }>;
}) {
  const session = await requireTeaching();
  const params = await searchParams;
  const scope = await teachingScope(session, params.as);

  const [courses, instructors] = await Promise.all([
    instructorCourses(scope),
    scope.isStaff ? instructorOptions() : Promise.resolve([]),
  ]);
  const nameById = new Map(instructors.map((person) => [person.id, person.name]));

  const rows: AdminModuleRow[] = courses.map((course) => ({
    id: course.id,
    position: course.position,
    title: course.title,
    short: course.short,
    summary: course.summary,
    facilitator: course.facilitator,
    icon: course.icon,
    isAssessment: course.isAssessment,
    topics: course.topics,
    outcomes: course.outcomes,
    classesTotal: course.classesTotal,
    classesUpcoming: course.classesUpcoming,
    materialsTotal: course.materialsTotal,
    materialsPublished: course.materialsPublished,
    assignmentsTotal: 0,
    inherited: course.shared,
    cohortId: course.cohortId,
    instructorId: course.instructorId,
    instructorName: course.instructorId
      ? (nameById.get(course.instructorId) ?? (course.instructorId === scope.ownerId ? scope.ownerName : null))
      : null,
  }));
  const board: AdminModulesSummary = {
    rows,
    counts: {
      modules: rows.length,
      publishedMaterials: courses.reduce((sum, row) => sum + row.materialsPublished, 0),
      draftMaterials: courses.reduce((sum, row) => sum + (row.materialsTotal - row.materialsPublished), 0),
      classesScheduled: courses.reduce((sum, row) => sum + row.classesTotal, 0),
      unpublishedModules: rows.filter((row) => row.classesTotal === 0).length,
    },
  };
  const classesAhead = courses.reduce((sum, row) => sum + row.classesUpcoming, 0);
  const materialsLive = board.counts.publishedMaterials;
  const sharedCount = courses.filter((row) => row.shared).length;

  return (
    <div className="space-y-5">
      {scope.isStaff ? (
        <ScopeBar scope={scope} instructors={instructors} basePath="/instructor/courses" />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.7rem] leading-tight">
            {scope.overseesAll ? "All courses" : "My courses"}
          </h1>
          <p className="mt-1 max-w-[68ch] text-[13px] text-muted-foreground">
            {scope.overseesAll
              ? "Every month in the curriculum — shared syllabus months and cohort-specific copies alike. Open a month to edit its plan, materials, classes and roster."
              : scope.actingAs
                ? `The months assigned to ${scope.ownerName}. Any change you make here is recorded against your account and attributed to their course.`
                : "The months assigned to you. Edit the plan, attach and publish materials, schedule classes and set up your Meet room — all from each month's page."}
          </p>
        </div>
        <Link
          href={withAs("/instructor/courses/new", scope)}
          className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          New course month
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Courses"
          value={courses.length}
          foot={
            sharedCount === courses.length
              ? courses.length > 0
                ? "All shared-syllabus months"
                : "Nothing assigned yet"
              : `${sharedCount} shared · ${courses.length - sharedCount} cohort-specific`
          }
          tone="leaf"
          icon={BookOpen}
        />
        <Stat
          label="Classes ahead"
          value={classesAhead}
          foot="Scheduled in the future, cancelled ones excluded"
          tone="water"
          icon={CalendarClock}
          emphasis
        />
        <Stat
          label="Materials live"
          value={materialsLive}
          foot={
            board.counts.draftMaterials > 0
              ? `${board.counts.draftMaterials} still in draft`
              : "Everything attached is published"
          }
          tone="moss"
          icon={Paperclip}
        />
      </div>

      <Card className="min-w-0 p-5">
        <CardHeader className="mb-1">
          <CardTitle>Months in view</CardTitle>
          <Link
            href={withAs("/instructor/calendar", scope)}
            className="text-[12.5px] font-semibold text-accent-strong hover:underline"
          >
            Open calendar
          </Link>
        </CardHeader>
        <ModuleGrid
          rows={rows}
          board={board}
          filtered={false}
          basePath="/instructor/courses"
          clearHref={withAs("/instructor/courses", scope)}
          linkFor={(row) => withAs(`/instructor/courses/${row.id}`, scope)}
          emptyTitle={
            scope.overseesAll
              ? "No curriculum months exist yet"
              : `No months are assigned to ${scope.actingAs ? scope.ownerName : "you"} yet`
          }
          emptyHint={
            scope.overseesAll
              ? "Add the first shared-syllabus month — it applies to every cohort. You can also import the office's curriculum with `pnpm db:curriculum`, then edit it here."
              : "Create a month here and it is assigned to you straight away. The programme office can also assign existing months to you from the admin curriculum screen."
          }
          scopeNote={
            scope.overseesAll
              ? "Staff view: includes shared-syllabus months and every cohort's copies."
              : "Only months assigned to this instructor are listed. A month with no class at its position is invisible to students."
          }
        />
      </Card>
    </div>
  );
}

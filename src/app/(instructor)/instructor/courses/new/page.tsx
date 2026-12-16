import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewModuleEditor } from "@/components/admin/new-module-editor";
import { ScopeBar } from "@/components/instructor/scope-bar";
import { instructorCourses } from "@/lib/services/instructor";
import { instructorOptions, teachingScope, withAs } from "@/lib/services/teaching";
import { requireTeaching } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "New course month" };

export default async function NewInstructorCoursePage({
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
  const sharedCount = courses.filter((course) => course.shared).length;
  const nextPosition = Math.min(24, sharedCount + 1);
  const backHref = withAs("/instructor/courses", scope);
  /* Staff creating a month while acting as an instructor assigns it to them
     automatically; as themselves they choose. Instructors never see the field —
     the server forces their own id on the new row. */
  const defaultInstructorId = scope.isStaff && scope.actingAs ? scope.ownerId : undefined;
  const ownerLabel = scope.actingAs ? scope.ownerName : scope.ownerName;

  return (
    <div className="space-y-4">
      {scope.isStaff ? (
        <ScopeBar scope={scope} instructors={instructors} basePath="/instructor/courses" />
      ) : null}

      <Link
        href={backHref}
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Back to courses
      </Link>

      <div className="max-w-[56rem] min-w-0">
        <p className="eyebrow">{scope.overseesAll ? "Curriculum · shared syllabus" : "My course"}</p>
        <h1 className="mt-1 font-display text-[1.4rem] leading-tight">Add a course month</h1>
        <p className="mt-1 break-words text-[12.5px] text-muted-foreground">
          Position {String(nextPosition).padStart(2, "0")} of 24 is the next free slot in the shared
          syllabus.{" "}
          {scope.isStaff
            ? scope.actingAs
              ? `It will be assigned to ${ownerLabel} and is editable by them and by the programme team.`
              : "Assign it to an instructor below, or leave it unassigned to keep it with the programme team."
            : `It is assigned to you (${ownerLabel}) as soon as you save, and you can edit, attach materials, schedule classes or delete it at any time.`}{" "}
          Nothing students can see is written until you save, and the month stays invisible to them
          until a class is scheduled at its position.
        </p>
      </div>

      <div className="max-w-[56rem] min-w-0">
        <NewModuleEditor
          nextPosition={nextPosition}
          cohortId={null}
          backHref={backHref}
          instructorOptions={scope.isStaff ? instructors : undefined}
          defaultInstructorId={defaultInstructorId}
        />
      </div>
    </div>
  );
}

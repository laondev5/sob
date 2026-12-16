import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewModuleEditor } from "@/components/admin/new-module-editor";
import { requireStaff } from "@/lib/session";
import { adminModuleBoard, pickCohort, scopeObjectId } from "@/lib/services/modules-admin";
import { instructorOptions } from "@/lib/services/teaching";

export const dynamic = "force-dynamic";
export const metadata = { title: "New module" };

/**
 * The blank editor at a real URL, so "New module" on the grid is a link rather
 * than state — `router.back()` and a reload never lose the destination. The
 * editor itself lives in a client wrapper because its cancel behaviour is a
 * navigation, which a Server Component cannot perform.
 */
export default async function NewModulePage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;

  /* Same resolution as the grid: a well-formed cohort or `shared` from the URL,
     otherwise the active cohort. The editor stores this scope against the new month. */
  const cohortParam = params.cohort?.trim() ?? "";
  const picked = await pickCohort(cohortParam || undefined);
  const scopeId = scopeObjectId(picked);
  const [board, instructors] = await Promise.all([
    adminModuleBoard(scopeId),
    instructorOptions(),
  ]);

  /* A suggestion only — two tabs can claim one slot, and `uniq_cohort_position`
     plus the action's pre-read settle it with a named rival. */
  const nextPosition = Math.min(24, board.rows.length + 1);
  const backHref = cohortParam
    ? `/admin/modules?cohort=${encodeURIComponent(picked.id)}`
    : "/admin/modules";

  return (
    <div className="space-y-4">
      <Link
        href={backHref}
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Back to modules
      </Link>

      <div className="max-w-[56rem] min-w-0">
        <p className="eyebrow">{picked.shared ? "Shared syllabus" : "Curriculum"}</p>
        <h1 className="mt-1 font-display text-[1.4rem] leading-tight">Add a month to the track</h1>
        <p className="mt-1 break-words text-[12.5px] text-muted-foreground">
          Position {String(nextPosition).padStart(2, "0")} of 24 is free in{" "}
          {picked.shared ? "the shared syllabus" : "this cohort"} right now. Nothing students can see is
          written until you press save, and the month stays invisible to them until a class is scheduled
          at its position.
        </p>
      </div>

      <div className="max-w-[56rem] min-w-0">
        <NewModuleEditor
          nextPosition={nextPosition}
          cohortId={scopeId ? scopeId.toHexString() : null}
          backHref={backHref}
          instructorOptions={instructors}
        />
      </div>
    </div>
  );
}

import { ObjectId } from "mongodb";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewModuleEditor } from "@/components/admin/new-module-editor";
import { requireStaff } from "@/lib/session";
import { adminModuleBoard, pickCohort } from "@/lib/services/modules-admin";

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

  /* Same resolution as the grid: a well-formed cohort from the URL, otherwise the
     active cohort. The editor stores this id against the new month. */
  const cohortParam = params.cohort?.trim() ?? "";
  const picked = await pickCohort(ObjectId.isValid(cohortParam) ? cohortParam : undefined);
  const scopeId = picked.all ? null : new ObjectId(picked.id);
  const board = await adminModuleBoard(scopeId);

  /* A suggestion only — two tabs can claim one slot, and `uniq_cohort_position`
     plus the action's pre-read settle it with a named rival. */
  const nextPosition = Math.min(24, board.rows.length + 1);

  return (
    <div className="space-y-4">
      <Link
        href="/admin/modules"
        className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Back to modules
      </Link>

      <div className="max-w-[56rem] min-w-0">
        <p className="eyebrow">Curriculum</p>
        <h1 className="mt-1 font-display text-[1.4rem] leading-tight">Add a month to the track</h1>
        <p className="mt-1 break-words text-[12.5px] text-muted-foreground">
          Position {String(nextPosition).padStart(2, "0")} of 24 is free in this cohort right now.
          Nothing students can see is written until you press save, and the month stays invisible to them
          until a class is scheduled at its position.
        </p>
      </div>

      <div className="max-w-[56rem] min-w-0">
        <NewModuleEditor
          nextPosition={nextPosition}
          cohortId={scopeId ? scopeId.toHexString() : null}
        />
      </div>
    </div>
  );
}

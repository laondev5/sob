"use client";

import { useRouter } from "next/navigation";
import { ModuleEditor, type InstructorOption } from "@/components/admin/module-editor";

/**
 * The blank editor, hosted at `/admin/modules/new` (and `/instructor/courses/new`)
 * so the list page has a real link target. `ModuleEditor` takes its cancel as a
 * callback and cannot navigate on its own from a Server Component, so this thin
 * client wrapper owns the only behaviour the route needs: Cancel (and a successful
 * save) return to the grid.
 */
export function NewModuleEditor({
  nextPosition,
  cohortId,
  backHref = "/admin/modules",
  instructorOptions,
  defaultInstructorId,
}: {
  nextPosition: number;
  cohortId: string | null;
  backHref?: string;
  instructorOptions?: InstructorOption[];
  defaultInstructorId?: string;
}) {
  const router = useRouter();
  return (
    <ModuleEditor
      initial={null}
      nextPosition={nextPosition}
      defaultCohortId={cohortId ?? ""}
      defaultInstructorId={defaultInstructorId}
      instructorOptions={instructorOptions}
      onCancel={() => router.push(backHref)}
    />
  );
}

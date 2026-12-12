"use client";

import { useRouter } from "next/navigation";
import { ModuleEditor } from "@/components/admin/module-editor";

/**
 * The blank editor, hosted at `/admin/modules/new` so the list page has a real
 * link target. `ModuleEditor` takes its cancel as a callback and cannot navigate
 * on its own from a Server Component, so this thin client wrapper owns the only
 * behaviour the route needs: Cancel (and a successful save) return to the grid.
 */
export function NewModuleEditor({
  nextPosition,
  cohortId,
}: {
  nextPosition: number;
  cohortId: string | null;
}) {
  const router = useRouter();
  const back = () => router.push("/admin/modules");
  return (
    <ModuleEditor
      initial={null}
      nextPosition={nextPosition}
      defaultCohortId={cohortId ?? ""}
      onCancel={back}
    />
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleExclamationPoint, LoaderCircle, Trash } from "lucide-react";
import { clearResultsOverrideAction } from "@/lib/actions/settings";
import { reportAction } from "@/lib/toast";

/**
 * Clears a manual results release date so the cohort falls back to the
 * assessment's own publish-results date. Setting an override belongs on the
 * results screen — this control only removes one, which is why it appears
 * solely on rows that actually have one.
 */
export function ClearOverrideButton({ cohortId, cohortName }: { cohortId: string; cohortName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    const envelope = await clearResultsOverrideAction({ cohortId }).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      `Override cleared — ${cohortName} now releases on its assessment date.`,
    );
    setPending(false);
    if (ok) router.refresh();
  }

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={pending}
      className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-danger disabled:opacity-55"
    >
      {pending ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
      ) : (
        <Trash className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      )}
      {pending ? "Clearing…" : "Clear override"}
    </button>
  );
}

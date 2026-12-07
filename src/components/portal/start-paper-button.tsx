"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyholeOpen, LoaderCircle } from "lucide-react";
import { startExamAction } from "@/lib/actions/portal";
import { reportAction } from "@/lib/toast";

/**
 * Starting is the one irreversible-looking thing on the page, so it is a button
 * with the rules written on it rather than a link that silently begins a clock.
 */
export function StartPaperButton({
  assessmentId,
  durationMinutes,
  questionCount,
}: {
  assessmentId: string;
  durationMinutes: number;
  questionCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function start() {
    if (busy) return;
    setBusy(true);
    const ok = await reportAction(
      startExamAction({ assessmentId }),
      `Paper started · ${questionCount} questions, ${durationMinutes} minutes on the clock.`,
    );
    setBusy(false);
    if (ok) router.refresh();
  }

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={busy}
      className="press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[14px] font-semibold text-accent-contrast disabled:opacity-60 sm:w-auto"
    >
      {busy ? (
        <LoaderCircle className="h-4.5 w-4.5 animate-spin" strokeWidth={2} aria-hidden="true" />
      ) : (
        <LockKeyholeOpen className="h-4.5 w-4.5" strokeWidth={2} aria-hidden="true" />
      )}
      {busy ? "Opening your paper…" : `Start the paper (${durationMinutes} min)`}
    </button>
  );
}

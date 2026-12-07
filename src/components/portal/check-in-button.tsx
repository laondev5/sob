"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, LogIn } from "lucide-react";
import { checkInAction } from "@/lib/actions/portal";
import { reportAction } from "@/lib/toast";

/**
 * Optimistic on the click, rolled back on a refusal: the row is what the student
 * is arguing about at the end of a term, so it must never quietly say "present"
 * when the server said no.
 */
export function CheckInButton({
  sessionId,
  alreadyMarked,
  closing = false,
}: {
  sessionId: string;
  alreadyMarked: string | null;
  closing?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(alreadyMarked);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (busy) return;
    setBusy(true);
    const previous = status;
    setStatus("pending");
    const ok = await reportAction(checkInAction({ sessionId }), (data) =>
      data.status === "late"
        ? "Marked late — better than absent, and it counts as half."
        : "You are marked present for this class.",
    );
    setBusy(false);
    if (!ok) {
      setStatus(previous);
      return;
    }
    router.refresh();
  }

  if (status && status !== "pending") {
    return (
      <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-success-soft px-3 text-[12px] font-semibold text-success">
        <CircleCheck className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Marked {status}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void send()}
      disabled={busy}
      className={`press inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold disabled:opacity-60 ${
        closing
          ? "border border-warning bg-warning-soft text-warning"
          : "bg-accent text-accent-contrast"
      }`}
    >
      {busy ? (
        <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
      ) : (
        <LogIn className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      )}
      {busy ? "Checking in…" : closing ? "Check in — closing" : "Check in"}
    </button>
  );
}

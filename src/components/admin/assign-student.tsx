"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { assignStudentToCohortAction } from "@/lib/actions/admin-people";
import { reportAction } from "@/lib/toast";

/**
 * Places one unassigned student on the cohort whose page is open. The action
 * mints a fresh registration number from that cohort's template and queues the
 * email, so the button only reports what the server decided.
 */
export function AssignStudent({
  userId,
  fullName,
  cohortId,
  cohortName,
}: {
  userId: string;
  fullName: string;
  cohortId: string;
  cohortName: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    const envelope = await assignStudentToCohortAction({ userId, cohortId }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), `${fullName} placed on ${cohortName}.`);
    setPending(false);
    if (ok) router.refresh();
  }

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={pending}
      className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-semibold text-accent-contrast disabled:opacity-60"
    >
      {pending ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
      ) : (
        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
      )}
      {pending ? "Placing…" : "Place here"}
    </button>
  );
}

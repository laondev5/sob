"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { markAllNotificationsReadAction } from "@/lib/actions/notifications";
import { reportAction } from "@/lib/toast";

export function MarkAllReadButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          await reportAction(
            markAllNotificationsReadAction(),
            ({ updated }) =>
              updated === 1 ? "Marked 1 notification as read." : `Marked ${updated} notifications as read.`,
          );
          router.refresh();
        })
      }
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
    >
      <CheckCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
      {pending ? "Marking…" : "Mark all read"}
    </button>
  );
}

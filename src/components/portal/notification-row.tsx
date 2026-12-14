"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { markNotificationsReadAction } from "@/lib/actions/notifications";
import { reportAction } from "@/lib/toast";
import type { NotificationListItem } from "@/lib/notifications";
import { formatWat, relativeTime } from "@/lib/utils";

export function NotificationRow({ item }: { item: NotificationListItem }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const title = `${item.title} — ${formatWat(item.createdAt, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })} UTC+1`;

  function open() {
    if (!item.read) {
      start(async () => {
        // Silent on success: opening the notification already shows it is read.
        // A failure still has to speak, or the dot quietly comes back.
        await reportAction(markNotificationsReadAction({ ids: [item.id] }), null);
        router.refresh();
      });
    }
    if (item.href) router.push(item.href);
  }

  return (
    <li className="border-b border-border-soft last:border-0">
      <button
        type="button"
        onClick={open}
        disabled={pending}
        title={title}
        className="flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2"
      >
        <span
          className={
            item.read
              ? "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-border"
              : "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-accent"
          }
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span
              className={
                item.read
                  ? "text-[13.5px] text-muted-foreground"
                  : "text-[13.5px] font-semibold text-heading"
              }
            >
              {item.title}
            </span>
            <span className="text-[11.5px] text-muted-foreground">{relativeTime(item.createdAt)}</span>
          </span>
          <span className="mt-0.5 block break-words text-[12.5px] leading-relaxed text-muted-foreground">
            {item.body}
          </span>
        </span>
      </button>
    </li>
  );
}

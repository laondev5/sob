"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Award,
  Bell,
  CalendarClock,
  CheckCheck,
  CircleCheck,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Hourglass,
  Inbox,
  Info,
  LogIn,
  Mail,
  Megaphone,
  Paperclip,
  SquarePen,
  Send,
  UserPlus,
} from "lucide-react";
import { markNotificationsReadAction } from "@/lib/actions/notifications";
import { reportAction } from "@/lib/toast";
import type { NotificationListItem } from "@/lib/notifications";
import type { NotificationType } from "@/lib/db/types";
import { cn, relativeTime } from "@/lib/utils";

const ICONS: Record<NotificationType, typeof Bell> = {
  class_reminder: CalendarClock,
  class_change: CalendarClock,
  assessment_reminder: ClipboardCheck,
  assessment_open: ClipboardCheck,
  assessment_submitted: Send,
  assignment_published: FileText,
  assignment_deadline: Hourglass,
  assignment_graded: CircleCheck,
  checkin_open: LogIn,
  deadline: SquarePen,
  application_received: Mail,
  application_update: Inbox,
  admission: UserPlus,
  result_published: GraduationCap,
  certificate_issued: Award,
  material_published: Paperclip,
  announcement: Megaphone,
  system: Info,
};

function capCount(unread: number) {
  return unread === 0 ? null : unread > 9 ? "9+" : String(unread);
}

export type NotificationsView = {
  /** Where "View all" goes. Omitted when the list page is not built yet. */
  allHref?: string;
  emptyNote: string;
  emptyCta?: { href: string; label: string };
};

const STUDENT_VIEW: NotificationsView = {
  allHref: "/portal/notifications",
  emptyNote: "Class reminders, results and announcements from your cohort land here.",
  emptyCta: { href: "/portal/calendar", label: "See the class calendar" },
};

export function NotificationBell({
  items,
  unread,
  view = STUDENT_VIEW,
}: {
  items: NotificationListItem[];
  unread: number;
  view?: NotificationsView;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [optimistic, applyRead] = useOptimistic(
    items,
    (state, ids: string[]) =>
      state.map((item) => (ids.includes(item.id) ? { ...item, read: true } : item)),
  );
  const [optimisticUnread, applyUnread] = useOptimistic(unread, (_state, count: number) => count);

  const badge = capCount(optimisticUnread);

  function read(ids: string[], announce?: string) {
    const newlyRead = optimistic.filter((item) => !item.read && ids.includes(item.id)).length;
    startTransition(async () => {
      applyRead(ids);
      applyUnread(Math.max(0, optimisticUnread - newlyRead));
      await reportAction(markNotificationsReadAction({ ids }), announce ?? null);
      router.refresh();
    });
  }

  function readAll() {
    const ids = optimistic.filter((item) => !item.read).map((item) => item.id);
    if (ids.length === 0) return;
    read(
      ids,
      ids.length === 1
        ? "Marked 1 notification as read."
        : `Marked ${ids.length} notifications as read.`,
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Notifications${badge ? `, ${badge} unread` : ""}`}
        className={cn(
          "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-heading transition-colors hover:border-accent",
          open && "border-accent",
        )}
      >
        <Bell className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
        {badge && (
          <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-accent px-1 text-[10px] font-bold leading-[18px] text-accent-contrast">
            {badge}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          className="z-50 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-border bg-surface shadow-float data-[state=open]:animate-in"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border-soft px-4 py-3">
            <div>
              <p className="text-[13.5px] font-semibold text-heading">Notifications</p>
              <p className="text-[11.5px] text-muted-foreground">
                {optimisticUnread > 0 ? `${optimisticUnread} unread` : "You are all caught up"}
              </p>
            </div>
            <button
              type="button"
              onClick={readAll}
              disabled={pending || optimisticUnread === 0}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-semibold text-heading transition-colors hover:bg-neutral-soft disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Mark all read
            </button>
          </div>

          <ul className="scroll-thin max-h-[min(60vh,420px)] overflow-y-auto">
            {optimistic.length === 0 && (
              <li className="px-4 py-8 text-center">
                <p className="text-[13px] font-semibold text-heading">Nothing yet</p>
                <p className="mx-auto mt-1 max-w-[26ch] text-[12px] text-muted-foreground">
                  {view.emptyNote}
                </p>
                {view.emptyCta && (
                  <Link
                    href={view.emptyCta.href}
                    className="mt-3 inline-block text-[12px] font-semibold text-accent-strong underline underline-offset-4"
                  >
                    {view.emptyCta.label}
                  </Link>
                )}
              </li>
            )}
            {optimistic.map((item) => {
              const Icon = ICONS[item.type] ?? Info;
              const body = (
                <>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                      item.read ? "bg-surface-2 text-muted-foreground" : "bg-accent-soft text-accent-strong",
                    )}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                      <span
                        className={cn(
                          "min-w-0 flex-1 text-[13px] leading-snug",
                          item.read ? "text-muted-foreground" : "font-semibold text-heading",
                        )}
                      >
                        {item.title}
                      </span>
                      {!item.read && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />
                      )}
                    </span>
                    <span className="mt-0.5 block break-words text-[12px] leading-snug text-muted-foreground">
                      {item.body}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground/80">
                      {relativeTime(item.createdAt)}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={item.id} className="border-b border-border-soft last:border-0">
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => (item.read ? undefined : read([item.id]))}
                      className="flex gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                    >
                      {body}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => (item.read ? undefined : read([item.id]))}
                      className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2"
                    >
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {view.allHref && (
            <Link
              href={view.allHref}
              className="block border-t border-border-soft px-4 py-3 text-center text-[12.5px] font-semibold text-heading transition-colors hover:bg-surface-2"
            >
              View all notifications
            </Link>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

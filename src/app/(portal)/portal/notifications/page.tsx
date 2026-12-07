import Link from "next/link";
import { BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import { MarkAllReadButton } from "@/components/portal/mark-all-read-button";
import { NotificationRow } from "@/components/portal/notification-row";
import { listNotifications } from "@/lib/notifications";
import { requireStudent } from "@/lib/session";
import { notificationFilterSchema, notificationPageSchema } from "@/lib/validation/notifications";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications" };

const PAGE_SIZE = 20;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireStudent();
  const params = await searchParams;
  const filter = notificationFilterSchema.parse(params.filter);
  const page = notificationPageSchema.parse(params.page);

  const { items, total } = await listNotifications(session.user.id, {
    page,
    pageSize: PAGE_SIZE,
    unreadOnly: filter === "unread",
  });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const unread = await listNotifications(session.user.id, { pageSize: 1, unreadOnly: true });

  const href = (nextPage: number, nextFilter = filter) => {
    const query = new URLSearchParams();
    if (nextFilter !== "all") query.set("filter", nextFilter);
    if (nextPage > 1) query.set("page", String(nextPage));
    const suffix = query.toString();
    return suffix ? `/portal/notifications?${suffix}` : "/portal/notifications";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.7rem] leading-tight">Notifications</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Everything sent to your inbox, in one place. Emails and in-app alerts come from the same
            event, so nothing gets lost.
          </p>
        </div>
        <MarkAllReadButton disabled={unread.total === 0} />
      </div>

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter notifications">
        {(["all", "unread"] as const).map((value) => (
          <Link
            key={value}
            href={href(1, value)}
            aria-current={filter === value ? "true" : undefined}
            className={cn(
              "rounded-xl border px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
              filter === value
                ? "border-transparent bg-primary text-primary-contrast"
                : "border-border bg-surface text-heading hover:border-accent",
            )}
          >
            {value === "all" ? `All (${total})` : `Unread (${unread.total})`}
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface px-5 py-14 text-center">
          <BellRing className="mx-auto mb-3 h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[15px] font-semibold text-heading">
            {filter === "unread" ? "No unread notifications" : "No notifications yet"}
          </p>
          <p className="mx-auto mt-1.5 max-w-[48ch] text-[13px] text-muted-foreground">
            {filter === "unread"
              ? "You are all caught up. New class reminders and results will show up here."
              : "Class reminders, assignment deadlines, application updates and results will appear here as they happen."}
          </p>
          <Link
            href="/portal/calendar"
            className="mt-4 inline-block rounded-xl border border-border bg-surface px-4 py-2 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
          >
            See the class calendar
          </Link>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-border bg-surface shadow-panel">
          {items.map((item) => (
            <NotificationRow key={item.id} item={item} />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-between gap-3 text-[13px]" aria-label="Pagination">
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          <span className="flex gap-2">
            {page > 1 ? (
              <Link
                href={href(page - 1)}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-border bg-surface px-3 font-semibold text-heading hover:border-accent"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
              </Link>
            ) : (
              <span aria-hidden="true" className="inline-flex h-9 items-center gap-1 rounded-xl border border-border px-3 text-muted-foreground opacity-50">
                <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
              </span>
            )}
            {page < pages ? (
              <Link
                href={href(page + 1)}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-border bg-surface px-3 font-semibold text-heading hover:border-accent"
              >
                Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <span aria-hidden="true" className="inline-flex h-9 items-center gap-1 rounded-xl border border-border px-3 text-muted-foreground opacity-50">
                Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}

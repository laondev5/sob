"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CircleQuestionMark, Menu, Search, X } from "lucide-react";
import { NotificationBell, type NotificationsView } from "./notification-bell";
import { PortalSidebar } from "./sidebar";
import { ThemeToggle } from "@/components/theme-provider";
import { crumbFor, NAV_BY_KEY, type NavKey } from "@/lib/nav";
import type { NotificationListItem } from "@/lib/notifications";
import { initials } from "@/lib/utils";

export function PortalShell({
  user,
  contextLabel,
  search,
  notifications,
  nav,
  navLabel,
  view,
  children,
}: {
  user: { name: string; subtitle: string };
  contextLabel: string;
  search?: { action: string; placeholder: string };
  notifications: { items: NotificationListItem[]; unread: number };
  nav: NavKey;
  navLabel: string;
  view?: NotificationsView;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);

  const sidebar = (
    <PortalSidebar
      name={user.name}
      subtitle={user.subtitle}
      contextLabel={contextLabel}
      nav={nav}
      navLabel={navLabel}
      badgeHref={view?.allHref}
      unreadNotifications={notifications.unread}
    />
  );

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* Pinned for the whole page height: `self-start` stops the flex row from
          stretching this wrapper to the content column, and a stretched wrapper
          leaves a sticky child nowhere to stick inside — which is how the rail
          ended up scrolling away with the page. */}
      <div className="hidden lg:sticky lg:top-0 lg:block lg:h-svh lg:self-start">{sidebar}</div>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/45"
          />
          <div className="scroll-thin relative h-full w-[86vw] max-w-[320px] overflow-y-auto shadow-float">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-heading"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-border bg-background/92 px-4 py-3 backdrop-blur lg:px-6">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-heading lg:hidden"
          >
            <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          <nav
            aria-label="Breadcrumb"
            className="hidden min-w-0 items-center gap-1.5 text-[12.5px] text-muted-foreground sm:flex"
          >
            <span>{navLabel}</span>
            <span aria-hidden="true">/</span>
            <b className="truncate font-semibold text-heading">
              {crumbFor(pathname, NAV_BY_KEY[nav])}
            </b>
          </nav>

          {search && (
          <form
            role="search"
            className="ml-auto hidden min-w-0 flex-1 justify-center md:flex lg:max-w-md"
            onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get("q");
              const query = typeof value === "string" ? value.trim() : "";
              router.push(query ? `${search.action}?q=${encodeURIComponent(query)}` : search.action);
            }}
          >
            <label className="relative block w-full">
              <span className="sr-only">Search the portal</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={params.get("q") ?? ""}
                placeholder={search.placeholder}
                className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-foreground outline-none transition focus:border-leaf focus:ring-3 focus:ring-accent/20"
              />
            </label>
          </form>
          )}

          {/* Always right-anchored. `md:ml-0` used to hand the pushing over to the
              search form, which the admin shell does not render — so the whole
              group sat against the breadcrumb on every staff page. */}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link
              href="/programme"
              aria-label="Programme help"
              title="Programme help"
              className="hidden h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-heading transition-colors hover:border-accent sm:inline-flex"
            >
              <CircleQuestionMark className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
            </Link>
            <ThemeToggle />
            <NotificationBell
              items={notifications.items}
              unread={notifications.unread}
              view={view}
            />
            <span className="ml-1 hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[12px] font-bold text-accent-strong sm:inline-flex">
              {initials(user.name)}
            </span>
          </div>
        </header>

        <main id="main" className="min-w-0 flex-1 px-4 py-5 lg:px-7 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

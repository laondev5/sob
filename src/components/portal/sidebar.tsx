"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandPlate } from "@/components/brand";
import { NAV_BY_KEY, type NavKey } from "@/lib/nav";
import { cn, initials } from "@/lib/utils";
import { SignOutButton } from "./sign-out-button";

/**
 * The portal rail. In light mode it is a forest panel — the one saturated
 * surface in the app, because it carries navigation labels and no body copy.
 * In dark mode the same token set resolves to coal, so the rail stays the
 * darkest thing on screen either way.
 */
export function PortalSidebar({
  name,
  subtitle,
  contextLabel,
  nav = "student",
  navLabel,
  badgeHref,
  unreadNotifications,
}: {
  name: string;
  subtitle: string;
  contextLabel: string;
  nav?: NavKey;
  navLabel: string;
  badgeHref?: string;
  unreadNotifications: number;
}) {
  const pathname = usePathname();
  return (
    <aside className="sidebar-panel flex w-full shrink-0 flex-col border-b lg:h-full lg:w-[17.5rem] lg:border-b-0 lg:border-r">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        {/* The rail is forest in light mode and coal in dark, so the mark keeps its
            own cream plate rather than sitting bare on a saturated surface. */}
        <BrandPlate size={40} className="rounded-2xl" />
        <span className="min-w-0">
          <span className="block font-display text-[15.5px] font-semibold leading-none text-[var(--sidebar-active-bg)]">
            PIGD
          </span>
          <span className="mt-1 block truncate text-[11px] text-[var(--sidebar-muted)]">
            School of Biodiversity
          </span>
        </span>
      </div>

      <div className="mx-4 mb-3 flex items-center gap-2 rounded-xl border border-[var(--sidebar-border)] bg-[var(--sidebar-hover)] px-3 py-2 text-[11.5px] font-semibold text-[var(--sidebar-fg)]">
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inset-0 animate-ping rounded-full bg-[var(--art-accent)] opacity-70" />
          <span className="relative h-2 w-2 rounded-full bg-[var(--art-accent)]" />
        </span>
        <span className="truncate">{contextLabel}</span>
      </div>

      <nav
        aria-label={navLabel}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-4 lg:px-2.5"
      >
        {NAV_BY_KEY[nav].map((section) => (
          <div key={section.group} className="mt-4 first:mt-1">
            <p className="px-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--sidebar-muted)]">
              {section.group}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active = item.exact
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const count = badgeHref && item.href === badgeHref ? unreadNotifications : 0;
                const Icon = item.icon;
                const rowClass = cn(
                  "sidebar-link flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium",
                  item.planned && "cursor-not-allowed opacity-55 hover:translate-x-0 hover:bg-transparent",
                );
                const badge = count > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10.5px] font-bold",
                      active
                        ? "bg-[var(--sidebar-active-fg)]/12 text-[var(--sidebar-active-fg)]"
                        : "bg-[var(--art-accent)]/22 text-[var(--art-accent)]",
                    )}
                  >
                    {count > 9 ? "9+" : count}
                  </span>
                );
                return (
                  <li key={item.href}>
                    {item.planned ? (
                      <button
                        type="button"
                        disabled
                        title="Coming in a later build"
                        className={rowClass}
                        aria-current={undefined}
                      >
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
                        <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.1em]">
                          Soon
                        </span>
                      </button>
                    ) : (
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        data-active={active || undefined}
                        className={rowClass}
                      >
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {badge}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="flex items-center gap-3 border-t border-[var(--sidebar-border)] px-4 py-3.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--art-accent)]/22 text-[12px] font-bold text-[var(--art-accent)]">
          {initials(name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-[var(--sidebar-active-bg)]">
            {name}
          </span>
          <span className="block truncate text-[11px] text-[var(--sidebar-muted)]">{subtitle}</span>
        </span>
        <SignOutButton className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--sidebar-border)] text-[var(--sidebar-muted)] transition-colors hover:border-[var(--art-accent)] hover:text-[var(--art-accent)] disabled:opacity-60" />
      </div>
    </aside>
  );
}

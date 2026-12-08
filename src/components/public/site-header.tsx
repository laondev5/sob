"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { BrandLockup } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";
import { APPLY_HREF, APPLY_LABEL, PUBLIC_NAV, SITE_NAME } from "@/lib/site";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const links = [...PUBLIC_NAV, { href: "/sign-in", label: "Sign in" }];

  return (
    <header className="site-header sticky top-0 z-50 border-b border-border/70 bg-background/85 backdrop-blur">
      <div className="wrap flex h-[68px] items-center gap-4">
        <Link href="/" className="flex min-w-0 items-center" aria-label="School of Biodiversity — home">
          {/* The lockup already carries the name and the PIGD line, so nothing is
              typeset beside it — one logo, not a logo and a label saying the same. */}
          <BrandLockup height={46} priority />
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 lg:flex">
          {links.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors",
                  active ? "bg-neutral-soft text-heading" : "text-muted-foreground hover:text-heading",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          {/* No theme control here on purpose: the public site is the brochure and
              it is light. Dark remains an opt-in inside the portal and admin. */}
          <Link
            href={APPLY_HREF}
            className={cn(buttonVariants({ variant: "gold", size: "sm" }), "hidden sm:inline-flex")}
          >
            {APPLY_LABEL}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="site-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-heading lg:hidden"
          >
            {open ? <X className="h-[18px] w-[18px]" /> : <Menu className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="site-nav"
          aria-label="Main"
          className="border-t border-border bg-surface px-5 py-4 lg:hidden"
        >
          <ul className="flex flex-col gap-1">
            {links.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-xl px-3 py-2.5 text-[14.5px] font-medium text-heading transition-colors hover:bg-neutral-soft"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="pt-2">
              <Link
                href={APPLY_HREF}
                onClick={() => setOpen(false)}
                className={cn(buttonVariants({ variant: "gold" }), "w-full")}
              >
                {APPLY_LABEL}
              </Link>
            </li>
          </ul>
          <p className="mt-3 text-[12px] text-muted-foreground">{SITE_NAME}</p>
        </nav>
      )}
    </header>
  );
}

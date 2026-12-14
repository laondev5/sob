import Link from "next/link";
import { BrandLockupOnDark } from "@/components/brand";
import { APPLY_HREF, APPLY_LABEL, LEGAL_LINKS, PUBLIC_NAV } from "@/lib/site";

export function SiteFooter({ contactEmail }: { contactEmail: string }) {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer bg-forest-panel text-forest-panel-muted">
      <div className="wrap">
        <div className="flex flex-wrap items-center justify-between gap-6 border-b border-white/10 py-12">
          <h2 className="max-w-[24ch] font-display text-[clamp(1.5rem,2.4vw,2rem)] text-forest-panel-foreground">
            Ready to work for the living world?
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={APPLY_HREF}
              className="inline-flex h-12 items-center rounded-xl bg-accent px-6 text-[15px] font-semibold text-accent-contrast transition-colors hover:bg-accent-hover"
            >
              {APPLY_LABEL}
            </Link>
            <a
              href={`mailto:${contactEmail}`}
              className="inline-flex h-12 items-center rounded-xl border border-white/20 px-6 text-[15px] font-semibold text-forest-panel-foreground transition-colors hover:border-accent"
            >
              Ask a question
            </a>
          </div>
        </div>

        <div className="grid gap-9 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <BrandLockupOnDark height={40} className="max-w-full" />
            <p className="mt-3 max-w-[34ch] text-[13px] leading-relaxed">
              A nine-month, live-online programme training the next generation of conservation
              practitioners — from field craft to policy.
            </p>
          </div>
          <div>
            <h3 className="font-sans text-[11px] font-semibold tracking-[0.12em] text-forest-panel-foreground uppercase">
              Programme
            </h3>
            <ul className="mt-3 space-y-1.5 text-[13.5px]">
              {PUBLIC_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="transition-colors hover:text-forest-panel-foreground">
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/sign-in" className="transition-colors hover:text-forest-panel-foreground">
                  Student portal
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="font-sans text-[11px] font-semibold tracking-[0.12em] text-forest-panel-foreground uppercase">
              Contact
            </h3>
            <ul className="mt-3 space-y-1.5 text-[13.5px]">
              <li>
                <a href={`mailto:${contactEmail}`} className="transition-colors hover:text-forest-panel-foreground">
                  {contactEmail}
                </a>
              </li>
              <li>Online · open worldwide</li>
              <li>Mon&ndash;Fri, 9:00&ndash;17:00 UTC+1</li>
            </ul>
          </div>
          <div>
            <h3 className="font-sans text-[11px] font-semibold tracking-[0.12em] text-forest-panel-foreground uppercase">
              Programme facts
            </h3>
            <ul className="mt-3 space-y-1.5 text-[13.5px]">
              <li>9 months · 9 modules</li>
              <li>1 online class per month</li>
              <li>Verifiable certificate</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 py-6 text-[12px]">
          <span>&copy; {year} School of Biodiversity. All rights reserved.</span>
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {LEGAL_LINKS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="transition-colors hover:text-forest-panel-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <span className="sm:ml-auto">All times are UTC+1.</span>
        </div>
      </div>
    </footer>
  );
}

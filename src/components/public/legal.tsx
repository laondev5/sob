import Link from "next/link";
import type { ReactNode } from "react";
import { Art } from "@/components/illustration";
import { formatWat } from "@/lib/utils";

/**
 * Shared shell for `/privacy` and `/terms`.
 *
 * Both documents are long enough that a student who is looking for one answer needs the
 * contents rail, and Google's verification review reads them for reachability: every
 * section heading is an anchor target so the consent screen can deep-link to the clause
 * it is describing rather than to the top of the page.
 */

type Text = string | ReactNode;

export type LegalRow = { term: string; detail: Text };

export type LegalSection = {
  h: string;
  p?: Text[];
  bullets?: Text[];
  rows?: LegalRow[];
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

export function LegalPage({
  eyebrow,
  title,
  intro,
  updated,
  summary,
  sections,
  contact,
  related,
}: {
  eyebrow: string;
  title: string;
  intro: Text;
  updated: Date;
  summary: Text[];
  sections: LegalSection[];
  contact: ReactNode;
  related: { href: string; label: string };
}) {
  const reviewed = formatWat(updated, { day: "numeric", month: "long", year: "numeric" });

  return (
    <article className="wrap py-10 lg:py-14">
      <div className="max-w-[52rem]">
        <p className="fine font-semibold uppercase tracking-[0.14em] text-accent-strong">{eyebrow}</p>
        <h1 className="display-2 mt-2.5 max-w-[22ch]">{title}</h1>
        <p className="lead mt-4">{intro}</p>
        <p className="fine mt-3.5">Last reviewed {reviewed}.</p>
      </div>

      <div className="mt-9 grid gap-9 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start">
        <div className="min-w-0 max-w-[52rem]">
          <section
            aria-labelledby="legal-short-version"
            className="rounded-[24px] border border-accent/25 bg-accent-soft p-5 sm:p-6"
          >
            <h2
              id="legal-short-version"
              className="font-display text-[1.05rem] font-semibold text-accent-strong"
            >
              The short version
            </h2>
            <ul className="mt-3 space-y-2.5">
              {summary.map((item, i) => (
                <li key={`s-${i}`} className="flex gap-2.5 text-[13.5px] leading-relaxed text-fg">
                  <span aria-hidden="true" className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span className="min-w-0">{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="mt-2">
            {sections.map((section) => (
              <section key={section.h} id={slugify(section.h)} className="scroll-mt-24 pt-9">
                <h2 className="font-display text-[1.18rem] font-semibold text-heading">{section.h}</h2>
                {section.p?.map((para, i) => (
                  <p key={`p-${i}`} className="mt-3 text-[14px] leading-relaxed text-fg">
                    {para}
                  </p>
                ))}
                {section.bullets ? (
                  <ul className="mt-3 space-y-2">
                    {section.bullets.map((bullet, i) => (
                      <li key={`b-${i}`} className="flex gap-2.5 text-[14px] leading-relaxed text-fg">
                        <span aria-hidden="true" className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/45" />
                        <span className="min-w-0">{bullet}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {section.rows ? (
                  <dl className="mt-4 divide-y divide-border-soft overflow-hidden rounded-2xl border border-border bg-surface">
                    {section.rows.map((row) => (
                      <div key={row.term} className="p-4 sm:grid sm:grid-cols-[minmax(0,12.5rem)_minmax(0,1fr)] sm:gap-x-5">
                        <dt className="text-[12.5px] font-semibold text-heading">{row.term}</dt>
                        <dd className="mt-1 min-w-0 text-[13px] leading-relaxed text-fg sm:mt-0">{row.detail}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </section>
            ))}
          </div>

          <div className="mt-10 flex items-start gap-3 rounded-2xl bg-surface-2 px-4 py-3.5">
            <Art art="policy" className="h-9 w-9 shrink-0" />
            <p className="min-w-0 text-[12.5px] leading-relaxed text-muted-foreground">{contact}</p>
          </div>

          <p className="mt-6 text-[12.5px] leading-relaxed text-muted-foreground">
            Read the other document here:{" "}
            <Link
              href={related.href}
              className="font-semibold text-accent-strong underline underline-offset-4"
            >
              {related.label}
            </Link>
            .
          </p>
        </div>

        <nav aria-label="Contents" className="lg:sticky lg:top-24">
          <h2 className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            On this page
          </h2>
          <ol className="mt-3 space-y-1.5 border-l border-border pl-3.5">
            {sections.map((section) => (
              <li key={section.h}>
                <a
                  href={`#${slugify(section.h)}`}
                  className="block text-[12.5px] leading-snug text-muted-foreground transition-colors hover:text-accent-strong"
                >
                  {section.h}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </article>
  );
}

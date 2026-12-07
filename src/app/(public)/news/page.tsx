import Link from "next/link";
import type { Metadata } from "next";
import { Newspaper, Search } from "lucide-react";
import { NewsCard } from "@/components/public/news-card";
import { buttonVariants } from "@/components/ui/button";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABEL, listNews } from "@/lib/services/publications";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "News & publications",
  description: "Announcements, field notes and research from the PIGD School of Biodiversity.",
};

type Props = { searchParams: Promise<{ q?: string; category?: string; page?: string }> };

export default async function NewsPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const { items, total, pages } = await listNews({ page, category: params.category, q: params.q });

  const href = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    if (params.q) next.set("q", params.q);
    if (params.category) next.set("category", params.category);
    for (const [key, value] of Object.entries(overrides)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!next.has("page") || next.get("page") === "1") next.delete("page");
    const query = next.toString();
    return query ? `/news?${query}` : "/news";
  };

  return (
    <div className="wrap py-12 lg:py-16">
      <span className="eyebrow eyebrow-line">News &amp; publications</span>
      <h1 className="display-2 mt-3.5">From the school</h1>
      <p className="lead mt-3.5">
        Announcements, field notes, facilitator profiles and research briefs. Everything here is
        written by the school.
      </p>

      <form className="mt-8 flex flex-wrap items-center gap-3" action="/news" method="get">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search stories</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search stories"
            className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[14px] text-foreground outline-none transition focus:border-leaf focus:ring-3 focus:ring-accent/20"
          />
        </label>
        {params.q && (
          <Link href={href({ q: undefined, page: undefined })} className={buttonVariants({ variant: "ghost", size: "md" })}>
            Clear
          </Link>
        )}
        <button type="submit" className={buttonVariants({ variant: "primary", size: "md" })}>
          Search
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        <Chip active={!params.category} href={href({ category: undefined, page: undefined })}>
          All
        </Chip>
        {NEWS_CATEGORIES.map((category) => (
          <Chip key={category} active={params.category === category} href={href({ category, page: undefined })}>
            {NEWS_CATEGORY_LABEL[category]}
          </Chip>
        ))}
      </div>

      {total === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-border bg-surface p-10 text-center">
          <span className="module-ico mx-auto h-12 w-12">
            <Newspaper className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 font-display text-[1.2rem] text-heading">
            {params.q || params.category ? "No stories match that filter" : "Nothing published yet"}
          </h2>
          <p className="fine mx-auto mt-2 max-w-md">
            {params.q || params.category
              ? "Try a different search term or category."
              : "News is published by the school from time to time. Check back soon."}
          </p>
          {(params.q || params.category) && (
            <Link href="/news" className={cn(buttonVariants({ variant: "outline" }), "mt-5")}>
              Reset filters
            </Link>
          )}
        </div>
      ) : (
        <>
          <p className="fine mt-8">
            {total} {total === 1 ? "story" : "stories"}
            {params.q ? ` matching “${params.q}”` : ""}
          </p>
          <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <NewsCard key={item.slug} publication={item} />
            ))}
          </div>

          {pages > 1 && (
            <nav aria-label="Pagination" className="mt-9 flex items-center justify-between gap-3">
              <Link
                href={href({ page: String(page - 1) })}
                aria-disabled={page <= 1}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  page <= 1 && "pointer-events-none opacity-55",
                )}
              >
                Previous
              </Link>
              <span className="text-[13px] text-muted-foreground">
                Page {page} of {pages}
              </span>
              <Link
                href={href({ page: String(page + 1) })}
                aria-disabled={page >= pages}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  page >= pages && "pointer-events-none opacity-55",
                )}
              >
                Next
              </Link>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function Chip({ active, href, children }: { active: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors",
        active
          ? "border-transparent bg-primary text-primary-contrast"
          : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading",
      )}
    >
      {children}
    </Link>
  );
}

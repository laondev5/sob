import Link from "next/link";
import type { Metadata } from "next";
import {
  CalendarClock,
  CircleCheck,
  Megaphone,
  Newspaper,
  PencilLine,
  Plus,
  Search,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { PublicationRowActions } from "@/components/admin/publication-row-actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneStyle } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import {
  listPublications,
  NEWS_STATUS_LABEL,
  type NewsStatusFilter,
} from "@/lib/services/modules-admin";
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABEL } from "@/lib/services/publications";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "News & publications" };

const PAGE_SIZE = 25;

const STATUS_FILTERS: NewsStatusFilter[] = ["all", "draft", "scheduled", "published"];

const STATUS_TONE: Record<NewsStatusFilter, "success" | "warn" | "neutral" | "info"> = {
  all: "neutral",
  published: "success",
  scheduled: "warn",
  draft: "neutral",
  archived: "info",
};

export default async function AdminNewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; category?: string; page?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;

  const statusParam = (params.status ?? "all") as NewsStatusFilter;
  const status: NewsStatusFilter = STATUS_FILTERS.includes(statusParam) ? statusParam : "all";
  const q = params.q?.trim() ?? "";
  const categoryParam = params.category?.trim() ?? "";
  const category = NEWS_CATEGORIES.includes(categoryParam as (typeof NEWS_CATEGORIES)[number])
    ? categoryParam
    : "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);

  const list = await listPublications({ status, q, category: category || undefined, page, perPage: PAGE_SIZE });

  /* The fourth tile counts this calendar year across every filter — it is a
     property of the newsroom, not of the current view. `listPublications` caps
     a read at 50 rows and sorts newest-first, so one bounded extra read covers
     the year whenever there are fewer than 50 published stories; beyond that the
     tile says it counted only what it could see rather than pretending. */
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const [recentPublished, scheduled] = await Promise.all([
    listPublications({ status: "published", sort: "newest", page: 1, perPage: 50 }),
    // The next story waiting to go live, if any — a detail worth surfacing on the tile.
    listPublications({ status: "scheduled", sort: "oldest", page: 1, perPage: 5 }),
  ]);
  let publishedThisYear = 0;
  for (const row of recentPublished.rows) if (row.publishedAt >= yearStart) publishedThisYear += 1;
  const lastVisible = recentPublished.rows.at(-1)?.publishedAt ?? null;
  /* Truncated only when older published rows exist *and* the oldest row we saw
     still falls inside the year — otherwise the window already covers it. */
  const yearTruncated = Boolean(
    recentPublished.total > recentPublished.rows.length && lastVisible && lastVisible >= yearStart,
  );
  const nextScheduled = scheduled.rows[0] ?? null;

  const filterHref = (over: { status?: string | null; category?: string | null; page?: number }) => {
    const next = new URLSearchParams();
    const nextStatus = over.status !== undefined ? over.status : status === "all" ? "" : status;
    const nextCategory = over.category !== undefined ? over.category : category;
    const nextPage = over.page !== undefined ? over.page : 1;
    if (q) next.set("q", q);
    if (nextStatus && nextStatus !== "all") next.set("status", nextStatus);
    if (nextCategory) next.set("category", nextCategory);
    if (nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/admin/news?${query}` : "/admin/news";
  };

  const filtered = Boolean(q || category || status !== "all");

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Live on /news"
          value={list.counts.published}
          foot={list.counts.published > 0 ? "Readers can see these now" : "Nothing is published yet"}
          tone="leaf"
          icon={CircleCheck}
        />
        <Stat
          label="Drafts"
          value={list.counts.draft}
          foot={list.counts.draft > 0 ? "Invisible until someone presses publish" : "No drafts waiting"}
          tone="gold"
          icon={PencilLine}
        />
        <Stat
          label="Scheduled"
          value={list.counts.scheduled}
          foot={
            list.counts.scheduled > 0 && nextScheduled
              ? `Next: “${nextScheduled.title.length > 32 ? `${nextScheduled.title.slice(0, 29)}…` : nextScheduled.title}” ${formatWat(nextScheduled.publishedAt, { day: "numeric", month: "short" })}`
              : list.counts.scheduled > 0
                ? "Published stories dated ahead — they go live on their own"
                : "Set a future date with “Published” to queue one"
          }
          tone="water"
          icon={CalendarClock}
          emphasis={list.counts.scheduled > 0}
        />
        <Stat
          label="Published this year"
          value={publishedThisYear}
          foot={
            yearTruncated
              ? `Counted from the ${recentPublished.rows.length} most recent of ${recentPublished.total} published — set a cap above 50 to see more`
              : "Across the whole newsroom, since 1 January"
          }
          tone="berry"
          icon={Megaphone}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Newsroom</CardTitle>
          <form method="GET" action="/admin/news" className="relative w-full max-w-[17rem] md:ml-auto">
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            {category ? <input type="hidden" name="category" value={category} /> : null}
            <label className="sr-only" htmlFor="news-q">
              Search by headline, standfirst, tag, slug or author
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <input
              id="news-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Headline, tag or author"
              className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </form>
          <Link
            href="/admin/news/new"
            className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            New story
          </Link>
        </CardHeader>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((key) => {
            const active = key === status;
            return (
              <Link
                key={key}
                href={filterHref({ status: active ? null : key })}
                aria-current={active ? "true" : undefined}
                className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {NEWS_STATUS_LABEL[key]}
                <span className="text-[11px] opacity-80">{list.counts[key]}</span>
              </Link>
            );
          })}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Category
          </span>
          <Link
            href={filterHref({ category: null })}
            aria-current={!category ? "true" : undefined}
            className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
              !category
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
            }`}
          >
            All
          </Link>
          {NEWS_CATEGORIES.map((option) => {
            const active = option === category;
            return (
              <Link
                key={option}
                href={filterHref({ category: active ? null : option })}
                aria-current={active ? "true" : undefined}
                className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                }`}
              >
                {NEWS_CATEGORY_LABEL[option]}
              </Link>
            );
          })}
        </div>

        {filtered ? (
          <p className="mt-3 text-[12px] text-muted-foreground">
            {list.total} stor{list.total === 1 ? "y" : "ies"} match
            {q ? ` “${q}”` : ""}
            {category ? ` · ${NEWS_CATEGORY_LABEL[category as keyof typeof NEWS_CATEGORY_LABEL]}` : ""}
            {status !== "all" ? ` · ${NEWS_STATUS_LABEL[status].toLowerCase()}` : ""}.
            <Link href="/admin/news" className="ml-2 font-semibold text-accent-strong">
              Clear filters
            </Link>
          </p>
        ) : null}

        {list.rows.length === 0 ? (
          filtered ? (
            <Empty
              className="mt-4"
              icon={<Newspaper />}
              title="No story matches these filters"
              hint="A story is found by its headline, standfirst, tag, address or author — exactly as typed. Try clearing the status chip first: drafts never appear under “Published”."
              action={
                <Link
                  href="/admin/news"
                  className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
                >
                  Show everything
                </Link>
              }
            />
          ) : (
            <Empty
              className="mt-4"
              icon={<Art art="books" className="h-10 w-10" />}
              title="The newsroom is empty"
              hint="Nothing reaches the public site until it is saved here with the status “Published”. A draft stays invisible; a published story dated ahead queues itself and goes live when that moment passes."
              action={
                <Link
                  href="/admin/news/new"
                  className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
                >
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Write the first story
                </Link>
              }
            />
          )
        ) : (
          <>
            {/* Grid above lg, stacked cards below — seven columns cannot survive 390px. */}
            <div className="mt-4 hidden grid-cols-[3.5rem_minmax(0,2.4fr)_8rem_6.5rem_9rem_minmax(0,1fr)_minmax(13rem,auto)] gap-3 border-b border-border pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>
                <span className="sr-only">Cover</span>
              </span>
              <span>Story</span>
              <span>Category</span>
              <span>Status</span>
              <span>Out</span>
              <span>Author</span>
              <span>
                <span className="sr-only">Actions</span>
              </span>
            </div>
            <ul className="mt-3 space-y-3 lg:mt-0 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {list.rows.map((row, index) => {
                const tone = toneFor(row.id, index);
                const published = row.storedStatus === "published" && row.status === "published";
                return (
                  <li key={row.id} className="lg:grid lg:grid-cols-[3.5rem_minmax(0,2.4fr)_8rem_6.5rem_9rem_minmax(0,1fr)_minmax(13rem,auto)] lg:items-center lg:gap-3 lg:py-2.5">
                    <div
                      style={toneStyle(tone)}
                      className="tint-card mb-2.5 flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden lg:mb-0 lg:h-11 lg:w-[3.5rem]"
                    >
                      {row.coverImage ? (
                        // eslint-disable-next-line @next/next/no-img-element -- the cover lives on a CDN or our own route, not a known image host
                        <img src={row.coverImage} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <Art art="sprout" className="h-8 w-8" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <Link href={`/admin/news/${row.id}`} className="block min-w-0">
                        <span className="block truncate text-[13.5px] font-semibold text-heading hover:underline">
                          {row.title}
                        </span>
                        <span className="tint-muted mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                          /news/{row.slug} · {row.words.toLocaleString()} words
                        </span>
                      </Link>
                    </div>

                    <div className="mt-2 lg:mt-0">
                      <span className="block truncate text-[12px] text-fg">
                        {NEWS_CATEGORY_LABEL[row.category]}
                      </span>
                    </div>

                    <div className="mt-2 lg:mt-0">
                      <Badge tone={STATUS_TONE[row.status]}>{NEWS_STATUS_LABEL[row.status]}</Badge>
                    </div>

                    <div className="mt-2 lg:mt-0">
                      <span className="block truncate text-[12px] font-semibold text-heading">
                        {formatWat(row.publishedAt, { day: "numeric", month: "short", year: "numeric" })}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted-foreground">
                        {relativeTime(row.publishedAt)}
                      </span>
                    </div>

                    <div className="mt-2 min-w-0 lg:mt-0">
                      <span className="block truncate text-[12px] text-fg">{row.author}</span>
                      {row.tags.length > 0 ? (
                        <span className="block truncate text-[11.5px] text-muted-foreground">
                          {row.tags.join(", ")}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2.5 lg:mt-0 lg:justify-self-end">
                      <PublicationRowActions
                        id={row.id}
                        title={row.title}
                        slug={row.slug}
                        isPublished={published}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {list.pages > 1 ? (
          <nav
            className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
            aria-label="Pagination"
          >
            <p className="text-[12px] text-muted-foreground">
              Page {list.page} of {list.pages} · {list.total} stor{list.total === 1 ? "y" : "ies"}
            </p>
            <div className="flex gap-2">
              <Link
                href={filterHref({ page: Math.max(1, list.page - 1) })}
                aria-disabled={list.page === 1}
                className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
                  list.page === 1
                    ? "pointer-events-none border-border text-muted-foreground opacity-60"
                    : "border-border text-heading hover:border-accent"
                }`}
              >
                Previous
              </Link>
              <Link
                href={filterHref({ page: Math.min(list.pages, list.page + 1) })}
                aria-disabled={list.page === list.pages}
                className={`press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold ${
                  list.page === list.pages
                    ? "pointer-events-none border-border text-muted-foreground opacity-60"
                    : "border-border text-heading hover:border-accent"
                }`}
              >
                Next
              </Link>
            </div>
          </nav>
        ) : null}
      </Card>
    </div>
  );
}

import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { NewsCard } from "@/components/public/news-card";
import { buttonVariants } from "@/components/ui/button";
import { findNews, moreNews, NEWS_CATEGORY_LABEL, readMinutes } from "@/lib/services/publications";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const publication = await findNews(slug);
  if (!publication) return { title: "Story not found" };
  return {
    title: publication.title,
    description: publication.seoDescription || publication.excerpt,
  };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const publication = await findNews(slug);
  if (!publication) notFound();

  const related = await moreNews(slug);

  return (
    <article className="wrap py-10 lg:py-14">
      <Link href="/news" className={`${buttonVariants({ variant: "ghost", size: "sm" })} -ml-3.5`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All stories
      </Link>

      <div className="mt-5 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-[11.5px] font-semibold text-accent-strong">
            {NEWS_CATEGORY_LABEL[publication.category] ?? publication.category}
          </span>
          <h1 className="display-2 mt-3.5 max-w-[26ch]">{publication.title}</h1>
          <p className="lead mt-4">{publication.excerpt}</p>
          <div className="fine mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{publication.author}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {formatWat(publication.publishedAt, { day: "numeric", month: "long", year: "numeric" })}
            </span>
            <span aria-hidden="true">·</span>
            <span>{readMinutes(publication)} min read</span>
            {publication.tags.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{publication.tags.join(", ")}</span>
              </>
            )}
          </div>

          {publication.coverImage && (
            <Image
              src={publication.coverImage}
              alt={publication.coverAlt ?? ""}
              width={1200}
              height={675}
              priority
              className="mt-8 aspect-[16/9] w-full rounded-3xl object-cover shadow-panel"
            />
          )}

          <div>
            {publication.body.map((block, index) => {
              if (block.type === "h2") {
                return (
                  <h2 key={index} className="mt-9 font-display text-[1.45rem] text-heading">
                    {block.text}
                  </h2>
                );
              }
              if (block.type === "quote") {
                return (
                  <blockquote
                    key={index}
                    className="mt-6 border-l-2 border-accent bg-surface-2 py-3 pl-5 pr-4 font-display text-[1.05rem] italic text-heading"
                  >
                    {block.text}
                  </blockquote>
                );
              }
              return (
                <p key={index} className="mt-4 text-[15.5px] leading-[1.75] text-foreground/90">
                  {block.text}
                </p>
              );
            })}
          </div>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24">
          {related.length > 0 && (
            <div>
              <h2 className="font-sans text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                More from the school
              </h2>
              <div className="mt-3 space-y-4">
                {related.map((item) => (
                  <NewsCard key={item.slug} publication={item} compact />
                ))}
              </div>
            </div>
          )}
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-panel">
            <h2 className="font-display text-[1.05rem] text-heading">Join the next cohort</h2>
            <p className="fine mt-2">
              Nine months, live online, one class a month. See the curriculum and admission
              requirements.
            </p>
            <Link href="/programme" className={`${buttonVariants({ variant: "primary", size: "sm" })} mt-4`}>
              Programme details
            </Link>
          </div>
        </aside>
      </div>
    </article>
  );
}

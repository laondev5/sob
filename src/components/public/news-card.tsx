import Image from "next/image";
import Link from "next/link";
import { Leaf } from "lucide-react";
import { NEWS_CATEGORY_LABEL, readMinutes, type NewsCategory } from "@/lib/services/publications";
import type { PublicationDoc } from "@/lib/db/types";
import { cn, formatWat } from "@/lib/utils";

const CATEGORY_TONE: Record<NewsCategory, string> = {
  announcement: "border-accent/30 bg-accent-soft text-accent-strong",
  field_notes: "border-[color:var(--success-text)]/25 bg-success-soft text-success",
  facilitators: "border-[color:var(--info-text)]/25 bg-info-soft text-info",
  research: "border-border bg-neutral-soft text-neutral",
};

export function NewsCard({
  publication,
  compact = false,
  className,
}: {
  publication: PublicationDoc;
  compact?: boolean;
  className?: string;
}) {
  const category = NEWS_CATEGORY_LABEL[publication.category] ?? publication.category;
  const label = `${formatWat(publication.publishedAt, { day: "numeric", month: "short", year: "numeric" })} · ${readMinutes(publication)} min read`;

  return (
    <Link href={`/news/${publication.slug}`} className={cn("news-card card-hover-lift", className)}>
      <div className="news-media relative">
        {publication.coverImage ? (
          <Image
            src={publication.coverImage}
            alt={publication.coverAlt ?? ""}
            fill
            sizes="(min-width: 1024px) 380px, 100vw"
          />
        ) : (
          <span className="grid h-full w-full place-items-center bg-surface-2 text-muted-foreground">
            <Leaf className="h-8 w-8" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className={compact ? "p-4" : "p-5"}>
        <span
          className={cn(
            "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
            CATEGORY_TONE[publication.category] ?? CATEGORY_TONE.research,
          )}
        >
          {category}
        </span>
        <h3 className={cn("clamp-2 font-display text-heading", compact ? "mt-2 text-[1rem]" : "mt-2.5 text-[1.12rem]")}>
          {publication.title}
        </h3>
        {!compact && <p className="fine clamp-2 mt-1.5">{publication.excerpt}</p>}
        <p className="fine mt-2.5">{label}</p>
      </div>
    </Link>
  );
}

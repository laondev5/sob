import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, Eye } from "lucide-react";
import { NewsEditor, type PublicationDraft } from "@/components/admin/news-editor";
import { blocksToText } from "@/lib/publication-rules";
import { Badge } from "@/components/ui/badge";
import { requireStaff } from "@/lib/session";
import { effectiveStatus, findEditablePublication } from "@/lib/services/modules-admin";
import { NEWS_CATEGORY_LABEL } from "@/lib/services/publications";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit story" };

export default async function EditStoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;

  const pub = await findEditablePublication(id);
  if (!pub) notFound();

  const draft: PublicationDraft = {
    id: String(pub._id),
    title: pub.title,
    slug: pub.slug,
    excerpt: pub.excerpt,
    category: pub.category,
    author: pub.author,
    tags: pub.tags ?? [],
    seoDescription: pub.seoDescription,
    status: pub.status,
    publishedAt: toLocalInput(pub.publishedAt),
    coverImage: pub.coverImage ?? null,
    coverAlt: pub.coverAlt ?? null,
    bodyText: blocksToText(pub.body),
  };

  const lane = effectiveStatus(pub);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin/news"
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent no-underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Newsroom
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-[1.25rem]">{pub.title}</h1>
          <p className="truncate text-[12px] text-muted-foreground">
            /news/{pub.slug} · {NEWS_CATEGORY_LABEL[pub.category]}
          </p>
        </div>
        <Badge tone={lane === "published" ? "success" : lane === "scheduled" ? "warn" : "neutral"}>
          {lane === "published" ? "Live" : lane}
        </Badge>
        {lane === "published" ? (
          <Link
            href={`/news/${pub.slug}`}
            target="_blank"
            rel="noreferrer noopener"
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent no-underline"
          >
            <Eye className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
            View live
          </Link>
        ) : null}
      </div>

      <NewsEditor initial={draft} />
    </div>
  );
}

/** `datetime-local` wants wall-clock text, not a UTC ISO stamp. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

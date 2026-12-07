import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, CircleExclamationPoint } from "lucide-react";
import { NewsEditor, type PublicationDraft } from "@/components/admin/news-editor";
import { Note } from "@/components/ui/empty";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "New story" };

/** The editor's shape for a blank document. `savePublicationAction` re-validates all of it. */
const BLANK: PublicationDraft = {
  title: "",
  slug: "",
  excerpt: "",
  category: "announcement",
  author: "School of Biodiversity",
  tags: [],
  seoDescription: "",
  status: "draft",
  publishedAt: new Date().toISOString().slice(0, 16),
  coverImage: null,
  coverAlt: null,
  bodyText: "",
};

export default async function NewStoryPage() {
  await requireStaff();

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
          <h1 className="truncate text-[1.25rem]">New story</h1>
          <p className="truncate text-[12px] text-muted-foreground">
            Saved as a draft until you press “Publish now”. Nothing here is public yet.
          </p>
        </div>
      </div>

      <Note tone="info" icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
        A story reaches the public site at /news only when its status is Published and its date has
        passed. Typing continues to work offline — the draft is kept in this browser tab until the
        save goes through.
      </Note>

      <NewsEditor initial={BLANK} />
    </div>
  );
}

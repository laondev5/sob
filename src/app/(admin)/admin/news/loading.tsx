import { LoaderCircle } from "lucide-react";

/** Route-level loading for the news CMS. A calm spinner, never a bare blank. */
export default function NewsSectionLoading() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-surface-2 px-5 py-16 text-center">
      <LoaderCircle className="h-6 w-6 animate-spin text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
      <p className="text-[13px] font-semibold text-heading">Loading the newsroom…</p>
      <p className="max-w-[40ch] text-[12px] leading-relaxed text-muted-foreground">
        Stories, drafts and scheduled posts are being read from the database.
      </p>
    </div>
  );
}

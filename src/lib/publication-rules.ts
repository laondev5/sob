/**
 * Categories and the reading-time estimate are needed by the editor, which runs in
 * the browser, and by the news pages, which run on the server. They used to live in
 * `services/publications.ts`, and importing them from a client component pulled
 * `mongodb` into the browser bundle — the build died on `Can't resolve 'tls'`. So the
 * pure part lives here and the service re-exports it; same precedent as
 * `google/url-rules.ts` against `google/calendar.ts`.
 *
 * Nothing in this file may import a server-only module, including the database.
 */
import type { PublicationDoc } from "@/lib/db/types";

export const NEWS_CATEGORIES = ["announcement", "field_notes", "facilitators", "research"] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NEWS_CATEGORY_LABEL: Record<NewsCategory, string> = {
  announcement: "Announcement",
  field_notes: "Field notes",
  facilitators: "Facilitators",
  research: "Research",
};

export function isCategory(value: string | undefined): value is NewsCategory {
  return !!value && (NEWS_CATEGORIES as readonly string[]).includes(value);
}

export function readMinutes(pub: Pick<PublicationDoc, "body">): number {
  const words = pub.body.reduce((sum, block) => sum + block.text.split(/\s+/).length, 0);
  return Math.max(1, Math.round(words / 200));
}

/** Blocks back into the marked-up text the editor's textarea edits. */
export function blocksToText(blocks: PublicationDoc["body"]): string {
  return blocks
    .map((block) => (block.type === "h2" ? `## ${block.text}` : block.type === "quote" ? `> ${block.text}` : block.text))
    .join("\n\n");
}

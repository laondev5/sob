import type { Filter } from "mongodb";
import { collections } from "@/lib/db/collections";
import type { PublicationDoc } from "@/lib/db/types";

export const NEWS_PAGE_SIZE = 9;

/* The editor needs these in the browser, so they live in a module that never
   touches the database. Re-exported here to keep every server caller's import
   and the public route's category filter pointed at one definition. */
export {
  NEWS_CATEGORIES,
  NEWS_CATEGORY_LABEL,
  isCategory,
  readMinutes,
  type NewsCategory,
} from "@/lib/publication-rules";
import { isCategory, type NewsCategory } from "@/lib/publication-rules";

export type NewsQuery = { page?: number; category?: string; q?: string };
export type NewsList = {
  items: PublicationDoc[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
};

export async function listNews({ page = 1, category, q }: NewsQuery = {}): Promise<NewsList> {
  const { publications } = await collections();
  const filter: Filter<PublicationDoc> = { status: "published" };
  if (isCategory(category)) filter.category = category;
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ title: rx }, { excerpt: rx }, { tags: rx }];
  }

  const safePage = Math.max(1, Math.floor(page) || 1);
  const [total, items] = await Promise.all([
    publications.countDocuments(filter),
    publications
      .find(filter)
      .sort({ publishedAt: -1 })
      .skip((safePage - 1) * NEWS_PAGE_SIZE)
      .limit(NEWS_PAGE_SIZE)
      .toArray(),
  ]);

  return { items, total, page: safePage, pages: Math.max(1, Math.ceil(total / NEWS_PAGE_SIZE)), pageSize: NEWS_PAGE_SIZE };
}

export async function latestNews(limit = 3): Promise<PublicationDoc[]> {
  const { publications } = await collections();
  return publications.find({ status: "published" }).sort({ publishedAt: -1 }).limit(limit).toArray();
}

export async function findNews(slug: string): Promise<PublicationDoc | null> {
  const { publications } = await collections();
  return publications.findOne({ slug, status: "published" });
}

export async function moreNews(slug: string, limit = 2): Promise<PublicationDoc[]> {
  const { publications } = await collections();
  return publications
    .find({ status: "published", slug: { $ne: slug } })
    .sort({ publishedAt: -1 })
    .limit(limit)
    .toArray();
}

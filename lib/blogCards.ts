import "server-only";
import { CATEGORIES, formatDate, type PostMeta } from "@/lib/blog";
import type { CardPost } from "@/components/blog/BlogList";

/** The small, ready-to-show shape of a post that the client-side list receives. */
export function toCard(p: PostMeta): CardPost {
  const c = CATEGORIES[p.category];
  return {
    slug: p.slug,
    title: p.title,
    summary: p.summary,
    date: formatDate(p.date),
    readingMin: p.readingMin,
    draft: p.draft,
    cover: p.cover,
    coverAlt: p.coverAlt,
    category: p.category,
    catLabel: c.label,
    color: c.color,
  };
}

export const categoryList = Object.entries(CATEGORIES).map(([id, c]) => ({ id, label: c.label, color: c.color }));

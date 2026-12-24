import "server-only";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { mediaPath } from "@/lib/postFormat";

export { mediaPath };

/* Blog posts are MDX files in content/blog/<slug>.mdx. Their pictures and small clips go in
   public/blog/<slug>/ and are written in a post as ./name.jpg. Large videos go on outside
   storage (Cloudflare R2 or YouTube), never in git. There is no database: the files are read
   at build time and every post becomes a static page. */

export const CATEGORIES = {
  tech: { label: "Tech", color: "#e8a65a" },
  travel: { label: "Travel", color: "#7fb2d8" },
  music: { label: "Music", color: "#e07ba0" },
  life: { label: "Life", color: "#86bd8f" },
} as const;
export type Category = keyof typeof CATEGORIES;

export type PostMeta = {
  slug: string;
  title: string;
  date: string; // YYYY-MM-DD
  updated?: string;
  summary: string;
  category: Category;
  tags: string[];
  cover?: string; // resolved to a /blog/<slug>/... or full URL
  coverAlt?: string;
  draft: boolean;
  readingMin: number;
};

export type Post = PostMeta & { body: string };

export const POSTS_DIR = path.join(process.cwd(), "content", "blog");
const DIR = POSTS_DIR;
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Addresses under /blog that are pages of their own, so no post can use them. */
export const RESERVED = new Set(["write", "tag", "rss", "rss-xml"]);

/* Drafts show on localhost (marked as drafts) and never in a production build. */
const showDrafts = process.env.NODE_ENV !== "production";


export function tagSlug(tag: string): string {
  return tag.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isoDate(v: unknown, field: string, file: string): string {
  // YAML turns 2026-12-10 into a Date; a quoted value stays a string.
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new Error(`${file}: "${field}" must be a date like 2026-12-10`);
  return d.toISOString().slice(0, 10);
}

function readPost(file: string): Post {
  const slug = file.replace(/\.mdx$/, "");
  if (!SLUG.test(slug)) throw new Error(`${file}: file name must be lowercase words joined by dashes`);
  if (RESERVED.has(slug)) throw new Error(`${file}: "${slug}" is used by a blog page; pick another file name`);
  const raw = fs.readFileSync(path.join(DIR, file), "utf8");
  const { data, content } = matter(raw);

  if (!data.title || typeof data.title !== "string") throw new Error(`${file}: "title" is missing`);
  if (!(data.category in CATEGORIES)) {
    throw new Error(`${file}: "category" must be one of ${Object.keys(CATEGORIES).join(", ")}`);
  }
  const words = content.replace(/^<Media .*$/gm, " ").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;

  return {
    slug,
    title: data.title,
    date: isoDate(data.date, "date", file),
    updated: data.updated ? isoDate(data.updated, "updated", file) : undefined,
    summary: typeof data.summary === "string" ? data.summary : "",
    category: data.category as Category,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    cover: data.cover ? mediaPath(slug, String(data.cover)) : undefined,
    coverAlt: data.coverAlt ? String(data.coverAlt) : undefined,
    draft: data.draft === true,
    readingMin: Math.max(1, Math.round(words / 220)),
    body: content,
  };
}

function loadAll(): Post[] {
  if (!fs.existsSync(DIR)) return [];
  return fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith(".mdx"))
    .map(readPost)
    .filter((p) => showDrafts || !p.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

function meta({ body: _body, ...m }: Post): PostMeta {
  return m;
}

/** Newest first. */
export function getAllPosts(): PostMeta[] {
  return loadAll().map(meta);
}

export function getPost(slug: string): Post | undefined {
  return loadAll().find((p) => p.slug === slug);
}

/** The posts either side of this one, in date order. */
export function getNeighbours(slug: string): { newer?: PostMeta; older?: PostMeta } {
  const all = getAllPosts();
  const i = all.findIndex((p) => p.slug === slug);
  return { newer: i > 0 ? all[i - 1] : undefined, older: i >= 0 ? all[i + 1] : undefined };
}

export function getAllTags(): { tag: string; slug: string; count: number }[] {
  const counts = new Map<string, { tag: string; count: number }>();
  for (const p of getAllPosts()) {
    for (const t of p.tags) {
      const s = tagSlug(t);
      const cur = counts.get(s);
      counts.set(s, { tag: cur?.tag ?? t, count: (cur?.count ?? 0) + 1 });
    }
  }
  return [...counts].map(([slug, v]) => ({ slug, ...v })).sort((a, b) => b.count - a.count);
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

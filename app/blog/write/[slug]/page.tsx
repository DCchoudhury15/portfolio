import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import matter from "gray-matter";
import Editor from "@/components/blog/editor/Editor";
import { POSTS_DIR, RESERVED, SLUG } from "@/lib/blog";
import { categoryList } from "@/lib/blogCards";
import { parseBody, type PostFields } from "@/lib/postFormat";
import "../../editor.css";

export const metadata: Metadata = { title: "Editing · Blog editor", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v) : "");

export default async function EditPage({ params }: { params: Promise<{ slug: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { slug } = await params;
  if (!SLUG.test(slug) || RESERVED.has(slug)) notFound();
  const file = path.join(POSTS_DIR, `${slug}.mdx`);
  if (!fs.existsSync(file)) notFound();

  const { data, content } = matter(fs.readFileSync(file, "utf8"));
  const fields: PostFields = {
    title: String(data.title ?? ""),
    date: day(data.date),
    updated: data.updated ? day(data.updated) : undefined,
    summary: String(data.summary ?? ""),
    category: String(data.category ?? "tech"),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    cover: data.cover ? String(data.cover) : undefined,
    coverAlt: data.coverAlt ? String(data.coverAlt) : undefined,
    draft: data.draft === true,
  };

  return (
    <div className="wrap">
      <Editor slug={slug} initialFields={fields} initialBlocks={parseBody(content)} cats={categoryList} />
    </div>
  );
}

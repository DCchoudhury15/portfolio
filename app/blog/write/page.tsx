import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PostsAdmin from "@/components/blog/editor/PostsAdmin";
import { CATEGORIES, formatDate, getAllPosts } from "@/lib/blog";
import { categoryList } from "@/lib/blogCards";
import "../editor.css";

export const metadata: Metadata = { title: "Write · Blog editor", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/* The blog editor only exists under `next dev`. On the live site this page is a 404. */
export default function WritePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const posts = getAllPosts().map((p) => ({
    slug: p.slug, title: p.title, date: formatDate(p.date), draft: p.draft,
    catLabel: CATEGORIES[p.category].label, color: CATEGORIES[p.category].color,
  }));
  return (
    <div className="wrap">
      <header className="blog-head">
        <span className="side">Blog editor · only on this laptop</span>
        <h1>Write</h1>
        <p>Posts save as files in <code>content/blog/</code>. A post goes live when it is set to “Ready to publish” and pushed to GitHub.</p>
      </header>
      <PostsAdmin posts={posts} cats={categoryList} />
    </div>
  );
}

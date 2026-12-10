import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PostsAdmin from "@/components/blog/editor/PostsAdmin";
import { CATEGORIES, formatDate, type Category } from "@/lib/blog";
import { canEdit, storeMode } from "@/lib/blogAuth";
import { getStore } from "@/lib/blogStore";
import { categoryList } from "@/lib/blogCards";
import "../editor.css";

export const metadata: Metadata = { title: "Write · Blog editor", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/* The list of posts and the box to start a new one. On this laptop it is always open; on the
   live site you sign in with GitHub first, and only the owner's account gets in. */
export default async function WritePage({ searchParams }: { searchParams: Promise<{ signin?: string }> }) {
  const mode = storeMode();
  if (mode === "off") notFound();
  const live = mode === "github";

  if (!(await canEdit())) {
    const { signin } = await searchParams;
    return (
      <div className="wrap">
        <header className="blog-head ed-signin">
          <span className="side">Blog editor</span>
          <h1>Write</h1>
          <p>Only the owner of this site can write here.</p>
          {signin === "denied" && <p className="ed-error ui" role="alert">That GitHub account is not allowed to write here.</p>}
          {signin === "failed" && <p className="ed-error ui" role="alert">Signing in did not work. Try again.</p>}
          <a className="ed-btn primary ui" href="/api/blog-auth/login">Sign in with GitHub</a>
        </header>
      </div>
    );
  }

  const posts = (await getStore()!.list()).map((p) => {
    const c = CATEGORIES[p.category as Category] ?? CATEGORIES.tech;
    return { slug: p.slug, title: p.title, date: p.date ? formatDate(p.date) : "", draft: p.draft, catLabel: c.label, color: c.color };
  });
  return (
    <div className="wrap">
      <header className="blog-head">
        <span className="side">{live ? "Blog editor" : "Blog editor · on this laptop"}</span>
        <h1>Write</h1>
        <p>
          {live
            ? "Saving a post commits it to GitHub, and the site updates about a minute later. Drafts stay hidden until you switch them to “Ready to publish”."
            : "Posts save as files in content/blog/. A post goes live when it is set to “Ready to publish” and pushed to GitHub."}
        </p>
        {live && (
          <form action="/api/blog-auth/logout" method="post">
            <button className="ed-btn ui" type="submit">Sign out</button>
          </form>
        )}
      </header>
      <PostsAdmin posts={posts} cats={categoryList} live={live} />
    </div>
  );
}

"use client";

import { useEffect, useRef } from "react";

/* Comments under a post, kept in this repo's GitHub Discussions by giscus (https://giscus.app).
   Readers sign in with GitHub to comment or react; there is no database here, and comments can be
   edited, hidden or deleted from the Discussions tab on GitHub. Each post has its own discussion,
   matched by the post's name, so it stays the same if the title changes.

   Turned on by filling in CATEGORY_ID below (see README, "Blog" > "Comments"). While it is empty
   the section does not show. */

const REPO = "DCchoudhury15/portfolio";
const REPO_ID = "R_kgDOVYq5TQ";
const CATEGORY = "Announcements";
const CATEGORY_ID = "DIC_kwDOVYq5Tc4DNHat";

export default function Comments({ slug }: { slug: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || !CATEGORY_ID) return;
    const s = document.createElement("script");
    s.src = "https://giscus.app/client.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    const attrs: Record<string, string> = {
      "data-repo": REPO,
      "data-repo-id": REPO_ID,
      "data-category": CATEGORY,
      "data-category-id": CATEGORY_ID,
      "data-mapping": "specific",
      "data-term": `blog/${slug}`,
      "data-strict": "1",
      "data-reactions-enabled": "1",
      "data-emit-metadata": "0",
      "data-input-position": "top",
      // Our own colours on top of giscus's see-through dark theme (public/giscus-theme.css). The
      // comment box runs on https://giscus.app, which may only load that file over https, so on
      // the laptop (http://localhost) it uses the plain see-through dark theme instead.
      "data-theme": location.protocol === "https:" ? `${location.origin}/giscus-theme.css` : "transparent_dark",
      "data-lang": "en",
      "data-loading": "lazy",
    };
    for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
    el.replaceChildren(s);
    return () => el.replaceChildren();
  }, [slug]);

  if (!CATEGORY_ID) return null;
  return (
    <section className="comments" aria-labelledby="comments-h">
      <h2 id="comments-h">Comments</h2>
      <p className="comments-note ui">Sign in with GitHub to leave a comment or a reaction.</p>
      <div ref={box} className="comments-box" />
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import SkyLook from "@/components/blog/SkyLook";

export type CardPost = {
  slug: string;
  title: string;
  summary: string;
  date: string; // already formatted
  readingMin: number;
  draft: boolean;
  cover?: string;
  coverAlt?: string;
  category: string;
  catLabel: string;
  color: string;
};

const GLYPH: Record<string, string> = { tech: "</>", travel: "↗", music: "♪", life: "☾" };

export function PostCard({ p, featured = false }: { p: CardPost; featured?: boolean }) {
  return (
    <article className={`post-card${featured ? " featured" : ""}`} style={{ ["--c" as string]: p.color }}>
      <Link href={`/blog/${p.slug}`}>
        <div className="card-art">
          {p.cover ? (
            <Image src={p.cover} alt={p.coverAlt ?? ""} fill sizes={featured ? "(max-width: 900px) 100vw, 640px" : "(max-width: 900px) 100vw, 420px"} />
          ) : (
            <span className="glyph" aria-hidden="true">{GLYPH[p.category] ?? "✦"}</span>
          )}
        </div>
        <div className="card-text">
          <div className="post-meta ui">
            <span className="chip">{p.catLabel}</span>
            {p.draft && <span className="chip draft">Draft</span>}
            <span>{p.date} · {p.readingMin} min read</span>
          </div>
          <h2>{p.title}</h2>
          <p>{p.summary}</p>
        </div>
      </Link>
    </article>
  );
}

/* The list on /blog with filter chips. The chosen category goes in the address as ?c=music, so a
   filtered list can be shared and the chip on a post links straight to it. */
export default function BlogList({ posts, cats }: { posts: CardPost[]; cats: { id: string; label: string; color: string }[] }) {
  const [cat, setCat] = useState("all");

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c && posts.some((p) => p.category === c)) setCat(c);
  }, [posts]);

  const pick = (c: string) => {
    setCat(c);
    const url = c === "all" ? "/blog" : `/blog?c=${c}`;
    window.history.replaceState(null, "", url);
  };

  const shown = cat === "all" ? posts : posts.filter((p) => p.category === cat);
  const used = cats.filter((k) => posts.some((p) => p.category === k.id));

  if (!posts.length) return <p className="blog-empty">Nothing here yet. The first post is on its way.</p>;

  return (
    <>
      <SkyLook category={cat} />
      <div className="chips ui" role="group" aria-label="Filter by topic">
        <button type="button" aria-pressed={cat === "all"} onClick={() => pick("all")}>
          All <small>{posts.length}</small>
        </button>
        {used.map((k) => (
          <button key={k.id} type="button" aria-pressed={cat === k.id} onClick={() => pick(k.id)} style={{ ["--c" as string]: k.color }}>
            <i aria-hidden="true" /> {k.label} <small>{posts.filter((p) => p.category === k.id).length}</small>
          </button>
        ))}
      </div>
      <div className="post-grid">
        {shown.map((p, i) => <PostCard key={p.slug} p={p} featured={i === 0 && shown.length > 2} />)}
      </div>
    </>
  );
}

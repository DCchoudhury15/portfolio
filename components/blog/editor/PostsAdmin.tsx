"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Row = { slug: string; title: string; date: string; draft: boolean; catLabel: string; color: string };
type Cat = { id: string; label: string; color: string };

/* /blog/write: every post (drafts too), and a box to start a new one. */
export default function PostsAdmin({ posts, cats, live = false }: { posts: Row[]; cats: Cat[]; live?: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [cat, setCat] = useState(cats[0]?.id ?? "tech");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/blog-editor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create", title, category: cat }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(j.error || "Could not create the post.");
    router.push(`/blog/write/${j.slug}`);
  };

  const remove = async (slug: string, t: string) => {
    const msg = live
      ? `Delete “${t}”? It is removed from the site; GitHub keeps the old version in the repo history.`
      : `Move “${t}” to content/blog/.trash/?`;
    if (!window.confirm(msg)) return;
    const r = await fetch("/api/blog-editor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "delete", slug }) });
    if (r.ok) router.refresh();
    else setError("Could not delete the post.");
  };

  return (
    <div className="ed-admin">
      <form className="ed-new" onSubmit={create}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title of a new post" aria-label="Title of a new post" />
        <div className="ed-cats ui" role="radiogroup" aria-label="Topic">
          {cats.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={cat === c.id} style={{ ["--c" as string]: c.color }} onClick={() => setCat(c.id)}>
              <i /> {c.label}
            </button>
          ))}
        </div>
        <button className="ed-btn primary ui" type="submit" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Start writing →"}</button>
      </form>
      {error && <p className="ed-error ui" role="alert">{error}</p>}

      <ul className="ed-list">
        {posts.map((p) => (
          <li key={p.slug} style={{ ["--c" as string]: p.color }}>
            <Link className="ed-list-main" href={`/blog/write/${p.slug}`}>
              <span className="post-meta ui">
                <span className="chip">{p.catLabel}</span>
                {p.draft ? <span className="chip draft">Draft</span> : <span className="chip live">Ready</span>}
                <span>{p.date}</span>
              </span>
              <b>{p.title}</b>
            </Link>
            <span className="ed-list-acts ui">
              <Link href={`/blog/write/${p.slug}`}>Edit</Link>
              {/* On the live site a draft has no page yet. */}
              {(!live || !p.draft) && <a href={`/blog/${p.slug}`} target="_blank" rel="noopener">View ↗</a>}
              <button type="button" onClick={() => remove(p.slug, p.title)}>Delete</button>
            </span>
          </li>
        ))}
        {!posts.length && <li className="ed-empty">No posts yet. Give the first one a title above.</li>}
      </ul>
    </div>
  );
}

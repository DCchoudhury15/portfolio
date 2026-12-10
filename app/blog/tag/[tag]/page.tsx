import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PostCard } from "@/components/blog/BlogList";
import { getAllPosts, getAllTags, tagSlug } from "@/lib/blog";
import { toCard } from "@/lib/blogCards";

type Props = { params: Promise<{ tag: string }> };

export function generateStaticParams() {
  return getAllTags().map((t) => ({ tag: t.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tag } = await params;
  const t = getAllTags().find((x) => x.slug === tag);
  if (!t) return {};
  return { title: `#${t.tag} · Writing · Divyanshu Choudhury`, alternates: { canonical: `/blog/tag/${tag}` } };
}

export default async function TagPage({ params }: Props) {
  const { tag } = await params;
  const t = getAllTags().find((x) => x.slug === tag);
  if (!t) notFound();
  const posts = getAllPosts().filter((p) => p.tags.some((x) => tagSlug(x) === tag)).map(toCard);
  return (
    <div className="wrap">
      <header className="blog-head">
        <Link className="back ui" href="/blog">← All writing</Link>
        <span className="side">Tag</span>
        <h1>#{t.tag}</h1>
        <p>{posts.length} {posts.length === 1 ? "post" : "posts"}</p>
      </header>
      <div className="post-grid">
        {posts.map((p) => <PostCard key={p.slug} p={p} />)}
      </div>
    </div>
  );
}

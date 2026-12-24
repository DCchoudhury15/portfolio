import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import ReadingBar from "@/components/blog/ReadingBar";
import SkyLook from "@/components/blog/SkyLook";
import Lightbox from "@/components/blog/Lightbox";
import OwnerLink from "@/components/blog/OwnerLink";
import Comments from "@/components/blog/Comments";
import CoffeeLink from "@/components/CoffeeLink";
import { CATEGORIES, formatDate, getAllPosts, getNeighbours, getPost, tagSlug } from "@/lib/blog";
import { renderPost } from "@/lib/mdx";

type Props = { params: Promise<{ slug: string }> };

// Every post is built ahead of time. An address that is not a post is a 404 (getPost finds
// nothing). Not using dynamicParams = false, because then `next dev` would not see a post the
// editor creates while it runs.
export function generateStaticParams() {
  return getAllPosts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = getPost((await params).slug);
  if (!post) return {};
  const title = `${post.title} · Divyanshu Choudhury`;
  return {
    title,
    description: post.summary,
    alternates: { canonical: `/blog/${post.slug}`, types: { "application/rss+xml": "/blog/rss.xml" } },
    openGraph: {
      title,
      description: post.summary,
      type: "article",
      url: `/blog/${post.slug}`,
      publishedTime: post.date,
      modifiedTime: post.updated ?? post.date,
      tags: post.tags,
    },
  };
}

export default async function PostPage({ params }: Props) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  const cat = CATEGORIES[post.category];
  const { newer, older } = getNeighbours(post.slug);
  const content = await renderPost(post.slug, post.body);

  return (
    <div className="wrap" style={{ ["--c" as string]: cat.color }}>
      <SkyLook category={post.category} />
      <ReadingBar color={cat.color} />
      <Lightbox />
      <article className="post">
<div className="post-top ui">
          <Link className="back" href="/blog">← All writing</Link>
          <OwnerLink href={`/blog/write/${post.slug}`}>✎ Edit this post</OwnerLink>
        </div>
        <header className="post-head">
          <div className="post-meta ui">
            <Link className="chip" href={`/blog?c=${post.category}`}>{cat.label}</Link>
            {post.draft && <span className="chip draft">Draft · only on localhost</span>}
            <time dateTime={post.date}>{formatDate(post.date)}</time>
            <span>· {post.readingMin} min read</span>
            {post.updated && <span>· updated {formatDate(post.updated)}</span>}
          </div>
          <h1>{post.title}</h1>
          <p className="post-lede">{post.summary}</p>
        </header>

        {post.cover && (
          <figure className="post-cover">
            <Image src={post.cover} alt={post.coverAlt ?? ""} width={1600} height={900} sizes="(max-width: 900px) 100vw, 1100px" priority />
          </figure>
        )}

        <div className="post-body">{content}</div>

        <footer className="post-end">
          {post.tags.length > 0 && (
            <ul className="tags ui" aria-label="Tags">
              {post.tags.map((t) => <li key={t}><Link href={`/blog/tag/${tagSlug(t)}`}>#{t}</Link></li>)}
            </ul>
          )}
          {/* Drafts get no comments: nobody else can see them yet. */}
          {!post.draft && <Comments slug={post.slug} />}
          {!post.draft && <CoffeeLink note="Liked this post? You can buy me a coffee." />}
          <nav className="post-nav ui" aria-label="More posts">
            {older ? (
              <Link href={`/blog/${older.slug}`}><small>← Older</small>{older.title}</Link>
            ) : <span />}
            {newer && (
              <Link className="newer" href={`/blog/${newer.slug}`}><small>Newer →</small>{newer.title}</Link>
            )}
          </nav>
        </footer>
      </article>
    </div>
  );
}

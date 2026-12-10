import type { Metadata } from "next";
import Link from "next/link";
import BlogList from "@/components/blog/BlogList";
import { getAllPosts } from "@/lib/blog";
import { categoryList, toCard } from "@/lib/blogCards";

export const metadata: Metadata = {
  title: "Writing · Divyanshu Choudhury",
  description: "Notes on tech, music and everything else.",
  alternates: { canonical: "/blog", types: { "application/rss+xml": "/blog/rss.xml" } },
  openGraph: { title: "Writing · Divyanshu Choudhury", description: "Notes on tech, music and everything else.", url: "/blog", type: "website" },
};

export default function BlogIndex() {
  const posts = getAllPosts().map(toCard);
  return (
    <div className="wrap">
      <header className="blog-head">
        <span className="side">Writing</span>
        {process.env.NODE_ENV === "development" && <Link className="dev-edit ui" href="/blog/write">✎ Write a post</Link>}
        <h1>Notes on tech, music <em>and everything else</em></h1>
        <p>Things I build and break, music I keep coming back to, and whatever else is on my mind.</p>
      </header>
      <BlogList posts={posts} cats={categoryList} />
    </div>
  );
}

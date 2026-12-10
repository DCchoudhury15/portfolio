import Link from "next/link";
import Nav from "@/components/Nav";
import NightSky from "@/components/NightSky";
import BlogOwl from "@/components/blog/BlogOwl";
import VisitorCount from "@/components/VisitorCount";

/* The blog keeps the night sky, dimmed so the page is calm to read, and the owl from the home
   page, which perches on the titles and pictures instead of a tree. */
export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NightSky />
      <div className="sky-dim" aria-hidden="true" />
      <Nav />
      <main className="blog">{children}</main>
      <BlogOwl />
      <footer className="blog-foot wrap ui">
        <Link href="/">← Home</Link>
        <Link href="/blog">All writing</Link>
        <a href="/blog/rss.xml">RSS feed</a>
      </footer>
      <VisitorCount className="blog-visitors" />
    </>
  );
}

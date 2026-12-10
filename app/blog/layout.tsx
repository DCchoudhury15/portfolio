import Link from "next/link";
import Nav from "@/components/Nav";
import NightSky from "@/components/NightSky";

/* The blog keeps the night sky but dims it, and leaves out the tree and the owl, so the page is
   calm to read. */
export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NightSky />
      <div className="sky-dim" aria-hidden="true" />
      <Nav />
      <main className="blog">{children}</main>
      <footer className="blog-foot wrap ui">
        <Link href="/">← Home</Link>
        <Link href="/blog">All writing</Link>
        <a href="/blog/rss.xml">RSS feed</a>
      </footer>
    </>
  );
}

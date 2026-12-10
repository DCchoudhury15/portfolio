import { ImageResponse } from "next/og";
import { CATEGORIES, formatDate, getAllPosts, getPost } from "@/lib/blog";

/* The preview card shown when a post link is shared on LinkedIn, X or WhatsApp. */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Blog post";

export function generateStaticParams() {
  return getAllPosts().map((p) => ({ slug: p.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const post = getPost((await params).slug);
  const cat = post ? CATEGORIES[post.category] : CATEGORIES.tech;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0b0a0d", color: "#ece4d6", fontFamily: "serif" }}>
        <div style={{ width: 18, height: "100%", background: cat.color }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 80px", flex: 1 }}>
          <div style={{ display: "flex", gap: 20, fontSize: 30, color: cat.color, fontFamily: "sans-serif" }}>
            <span>{cat.label}</span>
            <span style={{ color: "#9a919f" }}>{post ? formatDate(post.date) : ""}</span>
          </div>
          <div style={{ fontSize: post && post.title.length > 60 ? 64 : 80, lineHeight: 1.05, letterSpacing: -1 }}>{post?.title ?? "Writing"}</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "#9a919f", fontFamily: "sans-serif" }}>
            <span>Divyanshu Choudhury</span>
            <span>divyanshuchoudhury.vercel.app/blog</span>
          </div>
        </div>
      </div>
    ),
    size,
  );
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Editor from "@/components/blog/editor/Editor";
import { canEdit, storeMode } from "@/lib/blogAuth";
import { checkSlug, getStore } from "@/lib/blogStore";
import { categoryList } from "@/lib/blogCards";
import { parseBody } from "@/lib/postFormat";
import "../../editor.css";

export const metadata: Metadata = { title: "Editing · Blog editor", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function EditPage({ params }: { params: Promise<{ slug: string }> }) {
  const mode = storeMode();
  if (mode === "off") notFound();
  if (!(await canEdit())) redirect("/blog/write");
  let slug: string;
  try {
    slug = checkSlug((await params).slug);
  } catch {
    notFound();
  }
  const post = await getStore()!.read(slug);
  if (!post) notFound();
  return (
    <div className="wrap">
      <Editor slug={slug} initialFields={post.fields} initialBlocks={parseBody(post.body)} cats={categoryList} live={mode === "github"} />
    </div>
  );
}

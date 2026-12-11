import { canEdit, storeMode } from "@/lib/blogAuth";
import { checkSlug, draftMediaBytes } from "@/lib/blogStore";

// Runs on every request: it depends on who asks.
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".avif": "image/avif",
  ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac",
};

/* A picture or clip of a post, for the live editor. A draft's files are in the private drafts
   repo, so only the signed-in owner can see them, through here. A published post's files are on
   the site, so those requests are simply sent there. */
export async function GET(req: Request) {
  if (storeMode() !== "github" || !(await canEdit())) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  let slug: string;
  try {
    slug = checkSlug(url.searchParams.get("slug"));
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const name = url.searchParams.get("name") ?? "";
  if (!/^[\w][\w.-]*$/.test(name) || name.includes("..")) return new Response("Not found", { status: 404 });

  const bytes = await draftMediaBytes(slug, name).catch(() => undefined);
  if (!bytes) return Response.redirect(new URL(`/blog/${slug}/${name}`, url), 307);
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  return new Response(bytes, {
    headers: {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      // An SVG is shown as a picture, never run as a page.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

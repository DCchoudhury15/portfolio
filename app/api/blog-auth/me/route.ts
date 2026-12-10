import { canEdit } from "@/lib/blogAuth";

// Runs on every request: never built ahead of time or cached (the answer depends on who asks).
export const dynamic = "force-dynamic";

/* Lets the blog pages show "Edit this post" to the owner. Says nothing else. */
export async function GET() {
  return Response.json({ editor: await canEdit() }, { headers: { "Cache-Control": "private, no-store" } });
}

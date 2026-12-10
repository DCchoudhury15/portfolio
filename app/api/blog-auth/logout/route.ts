import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/blogAuth";

// Runs on every request: never built ahead of time or cached (the answer depends on who asks).
export const dynamic = "force-dynamic";

/* Signs out of the blog editor. A form POST from the editor page, so another site cannot sign you out with a link. */
export async function POST(req: Request) {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.redirect(new URL("/blog", req.url).toString(), 303);
}

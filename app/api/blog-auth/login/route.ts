import crypto from "node:crypto";
import { cookies } from "next/headers";
import { cookieBase, githubWeb, STATE_COOKIE, storeMode } from "@/lib/blogAuth";

// Runs on every request: never built ahead of time or cached (the answer depends on who asks).
export const dynamic = "force-dynamic";

/* Sends you to GitHub to sign in. It asks for no access to your repos, only who you are. */
export async function GET(req: Request) {
  if (storeMode() !== "github") return new Response("Not found", { status: 404 });
  const site = process.env.BLOG_SITE_URL || new URL(req.url).origin;
  const state = crypto.randomBytes(24).toString("base64url");
  (await cookies()).set(STATE_COOKIE, state, { ...cookieBase(), maxAge: 600 });
  const url = new URL(`${githubWeb()}/login/oauth/authorize`);
  url.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID!);
  url.searchParams.set("redirect_uri", `${site}/api/blog-auth/callback`);
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "false");
  return Response.redirect(url.toString(), 302);
}

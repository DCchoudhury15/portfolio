import { cookies } from "next/headers";
import { cookieBase, editorLogin, githubApi, githubWeb, makeSession, SESSION_COOKIE, STATE_COOKIE, storeMode } from "@/lib/blogAuth";

// Runs on every request: never built ahead of time or cached (the answer depends on who asks).
export const dynamic = "force-dynamic";

/* GitHub sends you back here after you sign in. The code it gives is swapped for a short-lived
   token, used once to ask GitHub who you are, and then thrown away. Only the owner's account
   gets the sign-in cookie. */
export async function GET(req: Request) {
  if (storeMode() !== "github") return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const site = process.env.BLOG_SITE_URL || url.origin;
  const jar = await cookies();
  const state = jar.get(STATE_COOKIE)?.value;
  jar.delete(STATE_COOKIE);
  const back = (q: string) => Response.redirect(`${site}/blog/write${q}`, 302);

  const code = url.searchParams.get("code");
  if (!code || !state || url.searchParams.get("state") !== state) return back("?signin=failed");

  const t: { access_token?: string } = await fetch(`${githubWeb()}/login/oauth/access_token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${site}/api/blog-auth/callback`,
    }),
    cache: "no-store",
  }).then((r) => r.json()).catch(() => ({}));
  if (!t.access_token) return back("?signin=failed");

  const user: { login?: unknown } = await fetch(`${githubApi()}/user`, {
    headers: { Authorization: `Bearer ${t.access_token}`, Accept: "application/vnd.github+json" },
    cache: "no-store",
  }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

  // The token was only needed to read the account name: give it back to GitHub.
  fetch(`${githubApi()}/applications/${process.env.GITHUB_CLIENT_ID}/token`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Basic ${Buffer.from(`${process.env.GITHUB_CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ access_token: t.access_token }),
  }).catch(() => {});

  if (typeof user.login !== "string" || user.login.toLowerCase() !== editorLogin()) return back("?signin=denied");
  const s = makeSession(user.login);
  jar.set(SESSION_COOKIE, s.value, { ...cookieBase(), maxAge: s.maxAge });
  return back("");
}

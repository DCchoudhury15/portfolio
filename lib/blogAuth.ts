import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";

/* Who may use the blog editor, and where it saves.

   - On this laptop (`next dev`): the editor writes files straight into the project. No login.
   - On the live site: the editor is on only when the GitHub keys below are set in Vercel. You sign
     in with GitHub; only the account in BLOG_EDITOR_LOGIN gets in. Saving makes a commit to the
     repo with BLOG_GITHUB_TOKEN (a token that can only write to this one repo), and Vercel
     rebuilds the site.
   - Live site without those keys: there is no editor at all (404).

   Environment variables for the live editor (set in Vercel, never in the repo):
     GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET   the GitHub OAuth app used to sign in
     BLOG_GITHUB_TOKEN                        fine-grained token, Contents read and write on this repo only
     SESSION_SECRET                           32 or more random characters, signs the sign-in cookie
   Optional: BLOG_EDITOR_LOGIN (default DCchoudhury15), BLOG_REPO (default DCchoudhury15/portfolio),
     BLOG_BRANCH (default main), BLOG_SITE_URL (default: the address the request came to). */

export const SESSION_COOKIE = "blog_session";
export const STATE_COOKIE = "blog_oauth_state";
const SESSION_DAYS = 30;

export const editorLogin = () => (process.env.BLOG_EDITOR_LOGIN || "DCchoudhury15").toLowerCase();
export const githubWeb = () => process.env.GITHUB_WEB_URL || "https://github.com"; // overridable only for tests
export const githubApi = () => process.env.GITHUB_API_URL || "https://api.github.com";

export type StoreMode = "local" | "github" | "off";

/** Where the editor saves: project files on this laptop, GitHub on the live site, or nowhere. */
export function storeMode(): StoreMode {
  if (process.env.NODE_ENV === "development" && process.env.BLOG_STORE !== "github") return "local";
  const e = process.env;
  const ready = e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET && e.BLOG_GITHUB_TOKEN && (e.SESSION_SECRET?.length ?? 0) >= 32;
  return ready ? "github" : "off";
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (data: string) => crypto.createHmac("sha256", process.env.SESSION_SECRET!).update(data).digest();

/** A cookie value that says "this browser signed in as <login>", which only this server can make. */
export function makeSession(login: string): { value: string; maxAge: number } {
  const maxAge = SESSION_DAYS * 86400;
  const body = b64url(JSON.stringify({ login: login.toLowerCase(), exp: Math.floor(Date.now() / 1000) + maxAge }));
  return { value: `${body}.${b64url(mac(body))}`, maxAge };
}

export function readSession(value: string | undefined): string | null {
  if (!value || !process.env.SESSION_SECRET) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const want = mac(body), got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const { login, exp } = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof login !== "string" || typeof exp !== "number" || exp < Date.now() / 1000) return null;
    return login === editorLogin() ? login : null;
  } catch {
    return null;
  }
}

/** True when this request may use the editor. */
export async function canEdit(): Promise<boolean> {
  const mode = storeMode();
  if (mode === "local") return true;
  if (mode === "off") return false;
  return readSession((await cookies()).get(SESSION_COOKIE)?.value) !== null;
}

export const cookieBase = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
});

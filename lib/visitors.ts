import "server-only";
import { createHash } from "node:crypto";

/* The public visitor number. It is kept in a small Redis database (Upstash, added from Vercel's
   Storage tab), as a HyperLogLog: Redis keeps only a fingerprint summary, from which it can tell
   roughly how many different people it has seen (within about 1%), but no one can read back
   who they were. Each person is a one-way hash of their IP address and browser, salted with a
   secret, so nothing personal is stored and the same person is counted once.

   Without the database keys the count is simply off, and the site hides it. */

const KEY = "visitors";

function redis() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export const counterOn = () => redis() !== null;

// Upstash's REST API: several commands in one request, answered in order.
async function pipeline(cmds: (string | number)[][]): Promise<unknown[]> {
  const db = redis();
  if (!db) throw new Error("no database");
  const res = await fetch(`${db.url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${db.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmds),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`database said ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  return out.map((r) => {
    if (r.error) throw new Error(r.error);
    return r.result;
  });
}

export function fingerprint(ip: string, browser: string) {
  const salt = process.env.VISITOR_SALT ?? process.env.SESSION_SECRET ?? "local";
  return createHash("sha256").update(`${salt}\n${ip}\n${browser}`).digest("base64url").slice(0, 22);
}

/** Count this person (if `who` is given) and return how many different people have visited. */
export async function visit(who: string | null): Promise<number> {
  const cmds: (string | number)[][] = who ? [["PFADD", KEY, who], ["PFCOUNT", KEY]] : [["PFCOUNT", KEY]];
  const out = await pipeline(cmds);
  return Number(out[out.length - 1]) || 0;
}

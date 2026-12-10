import { headers } from "next/headers";
import { canEdit } from "@/lib/blogAuth";
import { counterOn, fingerprint, visit } from "@/lib/visitors";

// Runs on every request: the answer changes with each new visitor.
export const dynamic = "force-dynamic";

// Search engines, link previews and scripts are not people.
const NOT_A_PERSON = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|curl|wget|python|httpclient|headless|lighthouse|monitor/i;

/* POST counts the visitor and answers { visitors: N }. It is safe to call on every page: the same
   person is only ever counted once. Not counted: bots, requests sent from other websites, and
   the site's owner when signed in to the blog editor. */
export async function POST() {
  if (!counterOn()) return Response.json({ visitors: null }, { headers: { "Cache-Control": "no-store" } });
  const h = await headers();
  const browser = h.get("user-agent") ?? "";
  const origin = h.get("origin");
  let sameSite = !origin;
  try {
    if (origin) sameSite = new URL(origin).host === (h.get("x-forwarded-host") ?? h.get("host"));
  } catch {}
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
  const counts = sameSite && ip && browser && !NOT_A_PERSON.test(browser) && !(await canEdit());
  try {
    const visitors = await visit(counts ? fingerprint(ip, browser) : null);
    return Response.json({ visitors }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ visitors: null }, { headers: { "Cache-Control": "no-store" } });
  }
}

// Server-only: my merged open-source pull requests, read live from the GitHub API so the
// contributions section keeps itself up to date. The page rebuilds at most once an hour.
//
// There is one card per GitHub organisation: PRs to different repositories of the same
// organisation share one card. The cards in content.ts are hand-written (names, languages, short
// titles, chosen PRs). Live data fills in around them: every card's count comes from GitHub, a PR
// merged after REVIEWED goes to the top of its organisation's card, and an organisation that is not
// on the page yet gets a card of its own.

import "server-only";
import { sessions as written, type Session } from "@/lib/content";

const USER = "DCchoudhury15";
// The day the hand-written cards were last checked against GitHub, and the total on that day.
const REVIEWED = "2026-11-04T00:00:00Z";
const REVIEWED_TOTAL = 38;
// How many PRs each card shows, and how many cards show; organisations past that join the "Also contributed to" line.
const PER_CARD = 1;
const MAX_CARDS = 6;
const HOUR = 3600;

type Pull = { repo: string; n: number; title: string; merged: string };

const headers = (): HeadersInit => ({
  Accept: "application/vnd.github+json",
  "User-Agent": "portfolio-contributions",
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
});

async function github<T>(path: string, revalidate = HOUR): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, { headers: headers(), next: { revalidate } });
  if (!res.ok) throw new Error(`GitHub ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

// Every merged pull request I opened on someone else's repository (the same search the profile README uses).
async function mergedUpstream(): Promise<{ total: number; pulls: Pull[] }> {
  const q = encodeURIComponent(`type:pr author:${USER} is:merged -user:${USER}`);
  type Page = { total_count: number; items: { repository_url: string; number: number; title: string; pull_request: { merged_at: string } }[] };
  const pulls: Pull[] = [];
  let total = 0;
  for (let page = 1; page <= 10; page++) {
    const data = await github<Page>(`/search/issues?q=${q}&per_page=100&page=${page}`);
    total = data.total_count;
    for (const it of data.items) {
      pulls.push({ repo: it.repository_url.replace(/^.*\/repos\//, ""), n: it.number, title: it.title, merged: it.pull_request.merged_at });
    }
    if (data.items.length < 100) break;
  }
  return { total, pulls: pulls.sort((a, b) => b.merged.localeCompare(a.merged)) };
}

// "feat(otel): add ollama spans (#12)" -> "Add ollama spans"
const tidy = (title: string) => {
  const t = title.replace(/^(feat|fix|chore|docs|refactor|perf|tests?|build|ci|style|revert)(\([^)]*\))?!?:\s*/i, "").replace(/\s*\(#\d+\)\s*$/, "").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const month = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const card = (p: Pull) => ({ repo: p.repo, n: p.n, title: tidy(p.title), date: month(p.merged) });

// "open-telemetry/opentelemetry-cpp" -> "open-telemetry"
const orgOf = (repo: string) => repo.split("/")[0].toLowerCase();

// The main languages across an organisation's repositories, like "C · Go · PHP": each repository's
// first language, then each one's second. Languages hardly change, so this is checked once a day.
async function languages(repos: string[]) {
  const ranked = await Promise.all(
    repos.map(async (repo) => {
      try {
        const bytes = await github<Record<string, number>>(`/repos/${repo}/languages`, 24 * HOUR);
        return Object.entries(bytes).sort((a, b) => b[1] - a[1]).map(([l]) => l);
      } catch {
        return [];
      }
    }),
  );
  const order = [0, 1].flatMap((rank) => ranked.map((langs) => langs[rank]).filter(Boolean));
  return [...new Set(order)].slice(0, 3).join(" · ");
}

// "Also contributed to ..." lists organisations without a card; one drops out once it gets a card.
const ALSO_ORGS: Record<string, string> = { "kcl-lang": "kcl-lang", Knative: "knative", Kuadrant: "Kuadrant", PipeCD: "pipe-cd", skrub: "skrub-data", skore: "probabl-ai", pgmpy: "pgmpy" };

// The name a new organisation's card gets: the name used above if it has one, else its login ("my-org" -> "My Org").
const NAMES: Record<string, string> = Object.fromEntries(Object.entries(ALSO_ORGS).map(([name, org]) => [org.toLowerCase(), name]));
const orgName = (org: string) => NAMES[org] ?? org.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "");

export type Contributions = { sessions: Session[]; total: number; also: string };

// Keeps the section short: one PR per card, at most MAX_CARDS cards, the rest named in one line.
function trim(sessions: Session[], also: string[], total: number): Contributions {
  const cards = sessions.map((s) => ({ ...s, prs: s.prs.slice(0, PER_CARD) }));
  return { sessions: cards.slice(0, MAX_CARDS), total, also: listOf([...cards.slice(MAX_CARDS).map((s) => s.name), ...also]) };
}

const asWritten = () => trim(written, Object.keys(ALSO_ORGS), REVIEWED_TOTAL);

export async function contributions(): Promise<Contributions> {
  let live: Awaited<ReturnType<typeof mergedUpstream>>;
  try {
    live = await mergedUpstream();
  } catch (err) {
    // While building or in development, fall back to the hand-written cards so the site always
    // builds. On the live site, throwing keeps the last good page instead of going back to them.
    if (process.env.NEXT_PHASE === "phase-production-build" || process.env.NODE_ENV === "development") return asWritten();
    throw err;
  }
  const isNew = (p: Pull) => p.merged > REVIEWED;
  const covered = new Set(written.flatMap((s) => s.prs.map((p) => orgOf(p.repo))));
  // The newest merge date of a card's PRs merged after REVIEWED, or "" if it has none.
  const newest = new Map<Session, string>();

  const updated = written.map((s) => {
    const orgs = new Set(s.prs.map((p) => orgOf(p.repo)));
    const mine = live.pulls.filter((p) => orgs.has(orgOf(p.repo)));
    const shown = new Set(s.prs.map((p) => `${p.repo}#${p.n}`));
    const fresh = mine.filter((p) => isNew(p) && !shown.has(`${p.repo}#${p.n}`));
    const session = { ...s, total: Math.max(s.total, mine.length), prs: [...fresh.map(card), ...s.prs] };
    newest.set(session, fresh[0]?.merged ?? "");
    return session;
  });

  // Organisations with a new merged PR and no card yet.
  const newOrgs = [...new Set(live.pulls.filter((p) => isNew(p) && !covered.has(orgOf(p.repo))).map((p) => orgOf(p.repo)))];
  const added = await Promise.all(
    newOrgs.map(async (org): Promise<Session> => {
      const mine = live.pulls.filter((p) => orgOf(p.repo) === org);
      const session = { name: orgName(org), lang: await languages([...new Set(mine.map((p) => p.repo))]), total: mine.length, prs: mine.slice(0, PER_CARD).map(card) };
      newest.set(session, mine[0].merged);
      return session;
    }),
  );

  // Cards with a PR merged after REVIEWED come first, newest first; the rest keep their written order.
  const cards = [...added, ...updated].sort((a, b) => (newest.get(b) ?? "").localeCompare(newest.get(a) ?? ""));

  const carded = new Set([...covered, ...newOrgs]);
  const also = Object.keys(ALSO_ORGS).filter((name) => !carded.has(ALSO_ORGS[name].toLowerCase()));

  return trim(cards, also, Math.max(live.total, REVIEWED_TOTAL));
}

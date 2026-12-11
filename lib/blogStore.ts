import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { POSTS_DIR, RESERVED, SLUG } from "@/lib/blog";
import { githubApi, storeMode } from "@/lib/blogAuth";
import { serializeBody, type Block, type PostFields } from "@/lib/postFormat";

/* Where the editor reads and saves posts.

   localStore:  this laptop. Posts are files in content/blog/, media in public/blog/<slug>/.
   githubStore: the live site. Vercel cannot keep files, so posts and media are read from and
                committed to GitHub; Vercel then rebuilds the site with them.
                A picture is uploaded as a git "blob" first (that changes nothing yet), and Save
                makes one commit holding the post and all its new files.

   Drafts are private. The site's repo is public (the comments need that), so a draft and its
   pictures live in a second, private repo (BLOG_DRAFTS_REPO, by default <site repo>-drafts) with
   the same folders. Publishing moves the post and its pictures into the site's repo; turning a
   post back into a draft moves them out again. New pictures are uploaded to the private repo
   first, so nothing is public before Publish. */

export type PostRow = { slug: string; title: string; date: string; draft: boolean; category: string };
export type StagedMedia = { path: string; sha: string };

export interface BlogStore {
  list(): Promise<PostRow[]>;
  read(slug: string): Promise<{ fields: PostFields; body: string } | undefined>;
  exists(slug: string): Promise<boolean>;
  save(slug: string, fields: PostFields, blocks: Block[], media: StagedMedia[]): Promise<void>;
  remove(slug: string): Promise<void>;
  /** Stores one media file and returns how a post refers to it (./name). */
  putMedia(slug: string, base: string, ext: string, bytes: Buffer): Promise<{ src: string; staged?: StagedMedia }>;
}

export function checkSlug(slug: unknown): string {
  if (typeof slug !== "string" || !SLUG.test(slug) || RESERVED.has(slug)) throw new Error("bad post name");
  return slug;
}

const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v) : "");

/** The editor's fields from a post file's header block. */
export function fieldsFrom(data: Record<string, unknown>): PostFields {
  return {
    title: String(data.title ?? ""),
    date: day(data.date),
    updated: data.updated ? day(data.updated) : undefined,
    summary: String(data.summary ?? ""),
    category: String(data.category ?? "tech"),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    cover: data.cover ? String(data.cover) : undefined,
    coverAlt: data.coverAlt ? String(data.coverAlt) : undefined,
    draft: data.draft === true,
  };
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The whole .mdx file for a post. */
export function postText(f: PostFields, blocks: Block[]): string {
  const head: Record<string, unknown> = {
    title: f.title.trim() || "Untitled",
    date: f.date || today(),
    summary: f.summary.trim(),
    category: f.category,
    tags: f.tags.map((t) => t.trim()).filter(Boolean),
    draft: !!f.draft,
  };
  if (f.updated) head.updated = f.updated;
  if (f.cover) head.cover = f.cover;
  if (f.coverAlt) head.coverAlt = f.coverAlt;
  return matter.stringify(serializeBody(blocks), head);
}

const row = (slug: string, raw: string): PostRow => {
  const f = fieldsFrom(matter(raw).data);
  return { slug, title: f.title, date: f.date, draft: f.draft, category: f.category };
};

/* ---------- this laptop ---------- */

const PUBLIC_BLOG = path.join(process.cwd(), "public", "blog");
const postFile = (slug: string) => path.join(POSTS_DIR, `${slug}.mdx`);
const exists = (p: string) => fs.access(p).then(() => true, () => false);

const localStore: BlogStore = {
  async list() {
    const names = (await fs.readdir(POSTS_DIR).catch(() => [] as string[])).filter((n) => n.endsWith(".mdx"));
    const rows = await Promise.all(names.map(async (n) => row(n.slice(0, -4), await fs.readFile(path.join(POSTS_DIR, n), "utf8"))));
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  },
  async read(slug) {
    const raw = await fs.readFile(postFile(slug), "utf8").catch(() => undefined);
    if (raw === undefined) return undefined;
    const { data, content } = matter(raw);
    return { fields: fieldsFrom(data), body: content };
  },
  exists: (slug) => exists(postFile(slug)),
  async save(slug, fields, blocks) {
    await fs.mkdir(POSTS_DIR, { recursive: true });
    // Write to a temp file and rename, so a crash never leaves half a post.
    const tmp = `${postFile(slug)}.tmp`;
    await fs.writeFile(tmp, postText(fields, blocks), "utf8");
    await fs.rename(tmp, postFile(slug));
  },
  async remove(slug) {
    // Moved into content/blog/.trash/ rather than deleted, so a mistake can be undone.
    const trash = path.join(POSTS_DIR, ".trash");
    const stamp = Date.now();
    await fs.mkdir(trash, { recursive: true });
    await fs.rename(postFile(slug), path.join(trash, `${slug}-${stamp}.mdx`));
    // Its pictures and clips go with it.
    const media = path.join(PUBLIC_BLOG, slug);
    if (await exists(media)) await fs.rename(media, path.join(trash, `${slug}-${stamp}-media`));
  },
  async putMedia(slug, base, ext, bytes) {
    const dir = path.join(PUBLIC_BLOG, slug);
    await fs.mkdir(dir, { recursive: true });
    let name = `${base}${ext}`;
    for (let i = 2; await exists(path.join(dir, name)); i++) name = `${base}-${i}${ext}`;
    await fs.writeFile(path.join(dir, name), bytes);
    return { src: `./${name}` };
  },
};

/* ---------- GitHub (live site) ---------- */

const siteRepo = () => process.env.BLOG_REPO || "DCchoudhury15/portfolio";
const draftsRepo = () => process.env.BLOG_DRAFTS_REPO || `${siteRepo()}-drafts`;
const branch = () => process.env.BLOG_BRANCH || "main";

async function gh<T>(repo: string, route: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${githubApi()}/repos/${repo}${route}`, {
    ...init,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.BLOG_GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!r.ok) {
    const which = repo === draftsRepo() ? "the private drafts repo" : "the site repo";
    const e = new Error(`GitHub said ${r.status} for ${route.split("?")[0]} in ${which}`) as Error & { status: number };
    e.status = r.status;
    throw e;
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}
const notFound = (e: unknown) => (e as { status?: number }).status === 404;

async function ghRead(repo: string, p: string): Promise<string | undefined> {
  try {
    const f = await gh<{ content: string; encoding: string }>(repo, `/contents/${p}?ref=${branch()}`);
    return Buffer.from(f.content, "base64").toString("utf8");
  } catch (e) {
    if (notFound(e)) return undefined;
    throw e;
  }
}

type TreeEntry = { path: string; mode: "100644"; type: "blob"; sha?: string | null; content?: string };

/** One commit on the branch with these changes. Retries if the branch moved in the meantime. */
async function commit(repo: string, entries: TreeEntry[], message: string) {
  for (let attempt = 0; ; attempt++) {
    const ref = await gh<{ object: { sha: string } }>(repo, `/git/ref/heads/${branch()}`);
    const head = await gh<{ tree: { sha: string } }>(repo, `/git/commits/${ref.object.sha}`);
    const tree = await gh<{ sha: string }>(repo, `/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: head.tree.sha, tree: entries }) });
    const c = await gh<{ sha: string }>(repo, `/git/commits`, { method: "POST", body: JSON.stringify({ message, tree: tree.sha, parents: [ref.object.sha] }) });
    try {
      await gh(repo, `/git/refs/heads/${branch()}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha, force: false }) });
      return;
    } catch (e) {
      // 422: someone else pushed first (for example from the laptop). Build on top of that and try again.
      if ((e as { status?: number }).status !== 422 || attempt >= 3) throw e;
    }
  }
}

/** Runs a step against the private drafts repo, turning "not found" into a clear next step. */
async function inDrafts<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 404 || status === 403) {
      throw new Error(`Could not reach the private drafts repo ${draftsRepo()}. Create it on GitHub as a private repo with a README, and give the editor's token access to it (Contents: read and write).`);
    }
    throw e;
  }
}

/** The post file names (without .mdx) in one repo. */
async function postNames(repo: string): Promise<string[]> {
  try {
    const items = await gh<{ name: string; type: string }[]>(repo, `/contents/content/blog?ref=${branch()}`);
    return items.filter((i) => i.type === "file" && i.name.endsWith(".mdx")).map((i) => i.name.slice(0, -4));
  } catch (e) {
    if (notFound(e)) return [];
    throw e;
  }
}

/** The media files (path and blob id) of one post in one repo. */
async function mediaOf(repo: string, slug: string): Promise<{ path: string; sha: string }[]> {
  try {
    const items = await gh<{ name: string; type: string; sha: string }[]>(repo, `/contents/public/blog/${slug}?ref=${branch()}`);
    return items.filter((i) => i.type === "file").map((i) => ({ path: `public/blog/${slug}/${i.name}`, sha: i.sha }));
  } catch (e) {
    if (notFound(e)) return [];
    throw e;
  }
}

/** Makes sure `repo` has this blob, copying it over from the other repo if needed. A blob's id
    is the hash of its bytes, so the copy has the same id. */
async function ensureBlob(repo: string, from: string, sha: string) {
  try {
    await gh(repo, `/git/blobs/${sha}`);
    return;
  } catch (e) {
    if (!notFound(e)) throw e;
  }
  const b = await gh<{ content: string; encoding: string }>(from, `/git/blobs/${sha}`);
  await gh(repo, `/git/blobs`, { method: "POST", body: JSON.stringify({ content: b.content.replace(/\n/g, ""), encoding: "base64" }) });
}

/** Reads a post from whichever repo has it. The site's copy wins if both do (that only happens if
    a move stopped half-way, and then the site's copy is what visitors see). */
async function locate(slug: string): Promise<{ repo: string; raw: string } | undefined> {
  const pub = await ghRead(siteRepo(), `content/blog/${slug}.mdx`);
  if (pub !== undefined) return { repo: siteRepo(), raw: pub };
  const priv = await ghRead(draftsRepo(), `content/blog/${slug}.mdx`);
  return priv === undefined ? undefined : { repo: draftsRepo(), raw: priv };
}

/** Reads one draft picture from the private repo, for the editor's preview. */
export async function draftMediaBytes(slug: string, name: string): Promise<ArrayBuffer | undefined> {
  const r = await fetch(`${githubApi()}/repos/${draftsRepo()}/contents/public/blog/${slug}/${encodeURIComponent(name)}?ref=${branch()}`, {
    cache: "no-store",
    headers: { Accept: "application/vnd.github.raw", Authorization: `Bearer ${process.env.BLOG_GITHUB_TOKEN}`, "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(`GitHub said ${r.status}`);
  return r.arrayBuffer();
}

const githubStore: BlogStore = {
  async list() {
    const [pub, priv] = await Promise.all([postNames(siteRepo()), postNames(draftsRepo()).catch(() => [] as string[])]);
    const rows = await Promise.all([
      ...pub.map(async (n) => {
        const raw = await ghRead(siteRepo(), `content/blog/${n}.mdx`);
        return raw === undefined ? undefined : row(n, raw);
      }),
      ...priv.filter((n) => !pub.includes(n)).map(async (n) => {
        const raw = await ghRead(draftsRepo(), `content/blog/${n}.mdx`);
        return raw === undefined ? undefined : { ...row(n, raw), draft: true };
      }),
    ]);
    return rows.filter((r): r is PostRow => !!r).sort((a, b) => b.date.localeCompare(a.date));
  },
  async read(slug) {
    const found = await locate(slug);
    if (!found) return undefined;
    const { data, content } = matter(found.raw);
    return { fields: fieldsFrom(data), body: content };
  },
  async exists(slug) {
    return (await locate(slug)) !== undefined;
  },
  async save(slug, fields, blocks, media) {
    const own = `public/blog/${slug}/`;
    for (const m of media) {
      if (!m.path.startsWith(own) || m.path.includes("..") || !/^[0-9a-f]{40}$/.test(m.sha)) throw new Error("bad media entry");
    }
    const title = fields.title.trim() || slug;
    const to = fields.draft ? draftsRepo() : siteRepo();
    const from = fields.draft ? siteRepo() : draftsRepo();

    // What the post has in the other repo moves over with it.
    const [oldPost, oldMedia] = await Promise.all([
      ghRead(from, `content/blog/${slug}.mdx`).catch(() => undefined),
      mediaOf(from, slug).catch(() => []),
    ]);
    const files = new Map<string, string>();
    for (const m of oldMedia) files.set(m.path, m.sha);
    for (const m of media) files.set(m.path, m.sha);
    // New uploads sit in the private repo until the post is published.
    for (const sha of new Set(files.values())) await ensureBlob(to, from, sha);

    const write = () => commit(
      to,
      [
        { path: `content/blog/${slug}.mdx`, mode: "100644", type: "blob", content: postText(fields, blocks) },
        ...[...files].map(([p, sha]) => ({ path: p, mode: "100644" as const, type: "blob" as const, sha })),
      ],
      fields.draft ? `Blog: save draft "${title}"` : `Blog: publish "${title}"`,
    );
    await (to === draftsRepo() ? inDrafts(write) : write());

    // Then it leaves the other repo, so a draft is never in the public one.
    if (oldPost !== undefined || oldMedia.length) {
      await commit(
        from,
        [
          ...(oldPost !== undefined ? [{ path: `content/blog/${slug}.mdx`, mode: "100644" as const, type: "blob" as const, sha: null }] : []),
          ...oldMedia.map((m) => ({ path: m.path, mode: "100644" as const, type: "blob" as const, sha: null })),
        ],
        fields.draft ? `Blog: move "${slug}" to the private drafts` : `Blog: published "${slug}", moved to the site`,
      );
    }
  },
  async remove(slug) {
    // Git keeps the history, so a deleted post can still be brought back. Its media go with it.
    for (const repo of [siteRepo(), draftsRepo()]) {
      const [post, files] = await Promise.all([
        ghRead(repo, `content/blog/${slug}.mdx`).catch(() => undefined),
        mediaOf(repo, slug).catch(() => []),
      ]);
      if (post === undefined && !files.length) continue;
      await commit(
        repo,
        [
          ...(post !== undefined ? [{ path: `content/blog/${slug}.mdx`, mode: "100644" as const, type: "blob" as const, sha: null }] : []),
          ...files.map((m) => ({ path: m.path, mode: "100644" as const, type: "blob" as const, sha: null })),
        ],
        `Blog: delete "${slug}"`,
      );
    }
  },
  async putMedia(slug, base, ext, bytes) {
    // A short random ending keeps names unique without asking GitHub what is already there.
    const name = `${base}-${Math.random().toString(36).slice(2, 7)}${ext}`;
    const blob = await inDrafts(() => gh<{ sha: string }>(draftsRepo(), `/git/blobs`, { method: "POST", body: JSON.stringify({ content: bytes.toString("base64"), encoding: "base64" }) }));
    return { src: `./${name}`, staged: { path: `public/blog/${slug}/${name}`, sha: blob.sha } };
  },
};

export function getStore(): BlogStore | undefined {
  const mode = storeMode();
  return mode === "local" ? localStore : mode === "github" ? githubStore : undefined;
}

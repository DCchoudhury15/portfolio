import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { POSTS_DIR, RESERVED, SLUG } from "@/lib/blog";
import { serializeBody, slugify, type Block, type PostFields } from "@/lib/postFormat";

/* The blog editor's back end. It writes post files into content/blog/ and uploads into
   public/blog/<slug>/. It only works under `next dev` on this machine: on the live site, and
   for any request from another host or another website, it answers 404. */

const PUBLIC_BLOG = path.join(process.cwd(), "public", "blog");
const TRASH = path.join(POSTS_DIR, ".trash");
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const IMAGE_MAX = 30 * 1024 * 1024;
const VIDEO_MAX = 40 * 1024 * 1024;
const AUDIO_MAX = 25 * 1024 * 1024;
const AUDIO_EXT = [".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".flac"];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const fail = (error: string, status = 400) => json({ error }, status);

function allowed(req: Request): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  if (!LOCAL.has(new URL(req.url).hostname)) return false;
  // A page on another website must not be able to make this browser call us.
  const origin = req.headers.get("origin");
  return !origin || LOCAL.has(new URL(origin).hostname);
}

const postFile = (slug: string) => path.join(POSTS_DIR, `${slug}.mdx`);
const exists = (p: string) => fs.access(p).then(() => true, () => false);

function checkSlug(slug: unknown): string {
  if (typeof slug !== "string" || !SLUG.test(slug) || RESERVED.has(slug)) throw new Error("bad post name");
  return slug;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function frontmatter(f: PostFields): Record<string, unknown> {
  const out: Record<string, unknown> = {
    title: f.title.trim() || "Untitled",
    date: f.date || today(),
    summary: f.summary.trim(),
    category: f.category,
    tags: f.tags.map((t) => t.trim()).filter(Boolean),
    draft: !!f.draft,
  };
  if (f.updated) out.updated = f.updated;
  if (f.cover) out.cover = f.cover;
  if (f.coverAlt) out.coverAlt = f.coverAlt;
  return out;
}

async function writePost(slug: string, fields: PostFields, blocks: Block[]) {
  await fs.mkdir(POSTS_DIR, { recursive: true });
  const text = matter.stringify(serializeBody(blocks), frontmatter(fields));
  // Write to a temp file and rename, so a crash never leaves half a post.
  const tmp = `${postFile(slug)}.tmp`;
  await fs.writeFile(tmp, text, "utf8");
  await fs.rename(tmp, postFile(slug));
}

async function freeName(dir: string, base: string, ext: string): Promise<string> {
  for (let i = 1; ; i++) {
    const name = i === 1 ? `${base}${ext}` : `${base}-${i}${ext}`;
    if (!(await exists(path.join(dir, name)))) return name;
  }
}

async function upload(form: FormData) {
  const slug = checkSlug(form.get("slug"));
  const file = form.get("file");
  if (!(file instanceof File)) return fail("no file");
  const dir = path.join(PUBLIC_BLOG, slug);
  await fs.mkdir(dir, { recursive: true });
  const ext = path.extname(file.name).toLowerCase();
  const base = slugify(path.basename(file.name, ext)) || "file";

  if (file.type.startsWith("video/") || [".mp4", ".webm", ".mov"].includes(ext)) {
    if (ext === ".mov" || file.type === "video/quicktime") {
      return fail("MOV files do not play in every browser. Save it as MP4 first, or upload it to YouTube and paste the link.");
    }
    if (file.size > VIDEO_MAX) {
      return fail(`This video is ${(file.size / 1048576).toFixed(0)} MB. Videos up to 40 MB can go here; upload longer ones to YouTube and paste the link.`);
    }
    const name = await freeName(dir, base, ext || ".mp4");
    await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
    return json({ src: `./${name}`, kind: "video" });
  }

  if (file.type.startsWith("audio/") || AUDIO_EXT.includes(ext)) {
    if (!AUDIO_EXT.includes(ext)) return fail("Audio has to be MP3, M4A, AAC, WAV, OGG, Opus or FLAC.");
    if (file.size > AUDIO_MAX) {
      return fail(`This audio file is ${(file.size / 1048576).toFixed(0)} MB. Files up to 25 MB can go here; for a long recording, save it as MP3 first.`);
    }
    const name = await freeName(dir, base, ext);
    await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
    return json({ src: `./${name}`, kind: "audio" });
  }

  if (file.type.startsWith("image/")) {
    if (file.size > IMAGE_MAX) return fail("This picture is over 30 MB.");
    const buf = Buffer.from(await file.arrayBuffer());
    if (ext === ".gif") {
      const name = await freeName(dir, base, ".gif"); // keep animation as it is
      await fs.writeFile(path.join(dir, name), buf);
      return json({ src: `./${name}`, kind: "image" });
    }
    // Turn the photo the right way up, shrink it to at most 2000px wide and save it as WebP,
    // so phone photos of 5-10 MB become a few hundred KB in the repo.
    const sharp = (await import("sharp")).default;
    let out: Buffer;
    try {
      out = await sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    } catch {
      return fail("Could not read this picture. If it is an iPhone HEIC photo, export it as JPG first.");
    }
    const name = await freeName(dir, base, ".webp");
    await fs.writeFile(path.join(dir, name), out);
    return json({ src: `./${name}`, kind: "image" });
  }
  return fail("Only pictures (JPG, PNG, WebP, GIF), videos (MP4, WebM) and audio (MP3, M4A, WAV, OGG, FLAC) can be added.");
}

export async function POST(req: Request) {
  if (!allowed(req)) return new Response("Not found", { status: 404 });
  try {
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      return await upload(await req.formData());
    }
    const body = await req.json();

    if (body.action === "create") {
      const title = String(body.title ?? "").trim();
      if (!title) return fail("Give the post a title first.");
      let base = slugify(title) || "post";
      if (RESERVED.has(base)) base = `${base}-post`;
      let slug = base;
      for (let i = 2; await exists(postFile(slug)); i++) slug = `${base}-${i}`;
      await writePost(slug, { title, date: today(), summary: "", category: body.category ?? "tech", tags: [], draft: true }, []);
      return json({ slug });
    }

    if (body.action === "save") {
      const slug = checkSlug(body.slug);
      if (!(await exists(postFile(slug)))) return fail("This post no longer exists.", 404);
      await writePost(slug, body.fields as PostFields, body.blocks as Block[]);
      return json({ ok: true, savedAt: Date.now() });
    }

    if (body.action === "delete") {
      // Moved into content/blog/.trash/ rather than deleted, so a mistake can be undone.
      const slug = checkSlug(body.slug);
      await fs.mkdir(TRASH, { recursive: true });
      await fs.rename(postFile(slug), path.join(TRASH, `${slug}-${Date.now()}.mdx`));
      return json({ ok: true });
    }

    return fail("unknown action");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "something went wrong", 500);
  }
}

export function GET(req: Request) {
  if (!allowed(req)) return new Response("Not found", { status: 404 });
  return fail("use POST");
}

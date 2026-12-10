import path from "node:path";
import { RESERVED } from "@/lib/blog";
import { canEdit, storeMode } from "@/lib/blogAuth";
import { checkSlug, getStore, today } from "@/lib/blogStore";
import { slugify, type Block, type PostFields } from "@/lib/postFormat";

// Runs on every request: never built ahead of time or cached (the answer depends on who asks).
export const dynamic = "force-dynamic";

/* The blog editor's back end. On this laptop it writes into the project; on the live site it
   commits to GitHub, and only for the signed-in owner (see lib/blogAuth.ts). Anyone else, and
   any request sent from another website, gets a 404. */

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
// The live site runs on Vercel, which refuses request bodies over about 4.5 MB.
const LIVE_MAX = 4.3 * 1024 * 1024;
const IMAGE_MAX = 30 * 1024 * 1024;
const VIDEO_MAX = 40 * 1024 * 1024;
const AUDIO_MAX = 25 * 1024 * 1024;
const AUDIO_EXT = [".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".flac"];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const fail = (error: string, status = 400) => json({ error }, status);
const hidden = () => new Response("Not found", { status: 404 });

async function allowed(req: Request): Promise<boolean> {
  const mode = storeMode();
  if (mode === "off") return false;
  const url = new URL(req.url);
  const origin = req.headers.get("origin");
  if (mode === "local") {
    if (!LOCAL.has(url.hostname)) return false;
    return !origin || LOCAL.has(new URL(origin).hostname);
  }
  // Live: the request must come from a page on this same site, from the signed-in owner.
  if (!origin || new URL(origin).host !== url.host) return false;
  return canEdit();
}

async function upload(form: FormData) {
  const store = getStore()!;
  const live = storeMode() === "github";
  const slug = checkSlug(form.get("slug"));
  const file = form.get("file");
  if (!(file instanceof File)) return fail("no file");
  if (live && file.size > LIVE_MAX) {
    return fail(`This file is ${(file.size / 1048576).toFixed(1)} MB. On the live site files up to 4 MB can be added. Put a longer video on YouTube and paste the link, or add it from the laptop.`);
  }
  const ext = path.extname(file.name).toLowerCase();
  const base = slugify(path.basename(file.name, ext)) || "file";
  const bytes = () => file.arrayBuffer().then((b) => Buffer.from(b));

  if (file.type.startsWith("video/") || [".mp4", ".webm", ".mov"].includes(ext)) {
    if (ext === ".mov" || file.type === "video/quicktime") {
      return fail("MOV files do not play in every browser. Save it as MP4 first, or upload it to YouTube and paste the link.");
    }
    if (file.size > VIDEO_MAX) return fail(`This video is ${(file.size / 1048576).toFixed(0)} MB. Videos up to 40 MB can go here; upload longer ones to YouTube and paste the link.`);
    return json({ ...(await store.putMedia(slug, base, ext || ".mp4", await bytes())), kind: "video" });
  }

  if (file.type.startsWith("audio/") || AUDIO_EXT.includes(ext)) {
    if (!AUDIO_EXT.includes(ext)) return fail("Audio has to be MP3, M4A, AAC, WAV, OGG, Opus or FLAC.");
    if (file.size > AUDIO_MAX) return fail(`This audio file is ${(file.size / 1048576).toFixed(0)} MB. Files up to 25 MB can go here; for a long recording, save it as MP3 first.`);
    return json({ ...(await store.putMedia(slug, base, ext, await bytes())), kind: "audio" });
  }

  if (file.type.startsWith("image/")) {
    if (file.size > IMAGE_MAX) return fail("This picture is over 30 MB.");
    const buf = await bytes();
    if (ext === ".gif") return json({ ...(await store.putMedia(slug, base, ".gif", buf)), kind: "image" }); // keeps the animation
    // Turn the photo the right way up, shrink it to at most 2000px and save it as WebP, so phone
    // photos of 5-10 MB become a few hundred KB. A WebP the browser already shrank is kept as it is.
    const sharp = (await import("sharp")).default;
    let out: Buffer;
    try {
      const meta = await sharp(buf).metadata();
      out = meta.format === "webp" && (meta.width ?? 0) <= 2000 && (meta.height ?? 0) <= 2000
        ? buf
        : await sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    } catch {
      return fail("Could not read this picture. If it is an iPhone HEIC photo, export it as JPG first.");
    }
    return json({ ...(await store.putMedia(slug, base, ".webp", out)), kind: "image" });
  }
  return fail("Only pictures (JPG, PNG, WebP, GIF), videos (MP4, WebM) and audio (MP3, M4A, WAV, OGG, FLAC) can be added.");
}

export async function POST(req: Request) {
  if (!(await allowed(req))) return hidden();
  const store = getStore()!;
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
      for (let i = 2; await store.exists(slug); i++) slug = `${base}-${i}`;
      const fields: PostFields = { title, date: today(), summary: "", category: body.category ?? "tech", tags: [], draft: true };
      await store.save(slug, fields, [], []);
      return json({ slug });
    }

    if (body.action === "save") {
      const slug = checkSlug(body.slug);
      if (!(await store.exists(slug))) return fail("This post no longer exists.", 404);
      await store.save(slug, body.fields as PostFields, body.blocks as Block[], Array.isArray(body.media) ? body.media : []);
      return json({ ok: true, savedAt: Date.now() });
    }

    if (body.action === "delete") {
      await store.remove(checkSlug(body.slug));
      return json({ ok: true });
    }

    return fail("unknown action");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "something went wrong", 500);
  }
}

export async function GET(req: Request) {
  if (!(await allowed(req))) return hidden();
  return fail("use POST");
}

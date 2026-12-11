/* The editor's view of a post, and how it turns into the .mdx file and back.

   A post body is a list of blocks. Each block is one paragraph (or heading, list, quote, code)
   with the photos and videos attached to it. In the file, a block's media come just before its
   text, one per line:

     <Media {...{"kind":"image","side":"left","src":"./photo.webp","caption":"..."}} />

     The paragraph the photo sits beside.

   Media props are written as one JSON object so they read back exactly. Any other line the
   editor does not know (hand-written MDX) is kept as a text block, untouched. This file has no
   server code, so both the editor page and the server use it. */

export type Side = "left" | "right" | "center" | "wide";
export type MediaKind = "image" | "video" | "audio" | "youtube" | "spotify";

export type Media = {
  id: string;
  kind: MediaKind;
  side: Side;
  src: string; // ./file in the post's folder, /path, or a full URL (YouTube or Spotify link)
  caption?: string;
  alt?: string;
  loop?: boolean; // video only: plays by itself, silent, like a GIF
};

export type Block = { id: string; text: string; media: Media[] };

export type PostFields = {
  title: string;
  date: string;
  updated?: string;
  summary: string;
  category: string;
  tags: string[];
  cover?: string;
  coverAlt?: string;
  draft: boolean;
};

const MEDIA_LINE = /^<Media \{\.\.\.(\{.*\})\} \/>$/;

let n = 0;
export const newId = () => `b${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Splits text into paragraphs on blank lines, keeping fenced code blocks whole. */
export function splitParagraphs(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let fence = false;
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && !line.trim()) {
      if (cur.length) out.push(cur.join("\n"));
      cur = [];
    } else cur.push(line);
  }
  if (cur.length) out.push(cur.join("\n"));
  return out;
}

export function parseBody(body: string): Block[] {
  const blocks: Block[] = [];
  let pending: Media[] = [];
  for (const para of splitParagraphs(body)) {
    const m = para.trim().match(MEDIA_LINE);
    if (m) {
      try {
        const props = JSON.parse(m[1]);
        pending.push({ id: newId(), kind: props.kind, side: props.side ?? "center", src: props.src, caption: props.caption, alt: props.alt, loop: props.loop });
        continue;
      } catch {
        /* not ours after all: keep it as text */
      }
    }
    blocks.push({ id: newId(), text: para, media: pending });
    pending = [];
  }
  // Media after the last paragraph get an empty block of their own.
  if (pending.length || !blocks.length) blocks.push({ id: newId(), text: "", media: pending });
  return blocks;
}

export function mediaLine(m: Media): string {
  const props: Record<string, unknown> = { kind: m.kind, side: m.side, src: m.src };
  if (m.caption) props.caption = m.caption;
  if (m.alt) props.alt = m.alt;
  if (m.kind === "video" && m.loop) props.loop = true;
  // "<" in a caption would end the JSX early; JSON can carry it escaped.
  return `<Media {...${JSON.stringify(props).replace(/</g, "\\u003c")}} />`;
}

export function serializeBody(blocks: Block[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    for (const m of b.media) parts.push(mediaLine(m));
    const t = b.text.trim();
    if (t) parts.push(t);
  }
  return parts.join("\n\n") + "\n";
}

/** Turns ./cover.jpg into /blog/<slug>/cover.jpg; leaves /paths and full URLs alone. */
export function mediaPath(slug: string, src: string): string {
  if (src.startsWith("./")) return `/blog/${slug}/${src.slice(2)}`;
  return src;
}

export function youtubeId(url: string): string | undefined {
  if (/^[\w-]{11}$/.test(url)) return url;
  return url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1];
}

/** A Spotify share link (song, album, playlist, artist, podcast) as its embed address and height. */
export function spotifyEmbed(url: string): { src: string; height: number; type: string } | undefined {
  const m = url.match(/open\.spotify\.com\/(?:intl-[\w-]+\/)?(track|album|playlist|artist|episode|show)\/(\w+)/);
  if (!m) return undefined;
  const short = m[1] === "track" || m[1] === "episode";
  return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}?theme=0`, height: short ? 152 : 352, type: m[1] };
}

/** What kind of link this is, for the editor's single "paste a link" box. */
export function linkKind(url: string): "youtube" | "spotify" | undefined {
  if (spotifyEmbed(url)) return "spotify";
  if (/youtu/.test(url) && youtubeId(url)) return "youtube";
  return undefined;
}

export function slugify(title: string): string {
  return title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "");
}

/* "Tidy" in the editor: fixes spacing in text written in one go, and makes every line of plain
   text its own paragraph. Code blocks, media lines, links, inline code and web addresses are left
   exactly as they are. Lists, quotes, headings and tables keep their line breaks. */
const KEEP_LINES = /^\s*([-*+] |\d+[.)] |>|#{1,6} |\||<)/;
// Pieces of a line that must not be touched: `inline code`, the (address) of a link, bare URLs.
const PROTECT = /(`[^`]*`|\]\([^)]*\)|https?:\/\/[^\s)]+)/g;

function tidyLine(line: string): string {
  return line
    .split(PROTECT)
    .map((part, k) => {
      if (k % 2 === 1) return part; // a protected piece
      return part
        .replace(/[ \t ]+/g, " ") // runs of spaces become one
        .replace(/ +([,.;:!?%)\]])/g, "$1") // no space before , . ; : ! ? ) ]
        .replace(/([([]) +/g, "$1") // no space after ( [
        .replace(/([,;:!?])(?=[A-Za-z(])/g, "$1 ") // one space after , ; : ! ? before a word
        .replace(/([a-z]{2,})\.(?=[A-Z](?:[a-z]|\s|$))/g, "$1. "); // "end.Next" and "end.I" get a space
    })
    .join("")
    .trim();
}

export function tidyText(text: string): string {
  const out: string[] = [];
  let fence = false;
  let prevPlain = false;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence;
      out.push(raw.trimEnd());
      prevPlain = false;
      continue;
    }
    if (fence) { out.push(raw); continue; }
    if (!raw.trim()) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      prevPlain = false;
      continue;
    }
    if (KEEP_LINES.test(raw)) {
      out.push(raw.trimEnd().replace(/^(\s*)(.*)$/, (_, lead: string, rest: string) => lead + tidyLine(rest)));
      prevPlain = false;
      continue;
    }
    // Plain text right under plain text starts a new paragraph.
    if (prevPlain) out.push("");
    out.push(tidyLine(raw));
    prevPlain = true;
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

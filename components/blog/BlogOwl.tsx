"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { hatchOwl, type OwlRun, type Perch } from "@/lib/owlRunner";
import OwlSpot from "@/components/OwlSpot";

/* The white owl from the home page, on the blog. There is no tree here, so it perches on the
   page's title and on the top edge of pictures, videos, players and post cards. As you scroll it
   flies to whatever is nearest the middle of the screen, and stays put while its perch is still
   comfortably in view. Click it for a call. Not on the editor pages. */

// Things the owl can sit on, and how far along their top edge it sits (0 = left, 1 = right).
const media = (side: string) =>
  ["img:not(.yt img)", "video", ".yt", ".audio-box", "iframe"].map((m) => `.post-body ${side} ${m}`).join(", ");
const SPOTS: [string, number][] = [
  [media(".side-left"), 0.68],
  [media(".side-right"), 0.32],
  [`${media(".side-center")}, ${media(".side-wide")}, ${media(".post-media.wide")}, .post-body .gallery-grid img`, 0.88],
  [".post-cover img", 0.86],
  [".post-card .card-art", 0.84],
];
const TITLES = ".blog-head h1, .post-head h1";

/** The owl's height for the screen, in CSS pixels from feet to crown: smaller on tablets and phones. */
const owlSize = () => (innerWidth < 700 ? 56 : innerWidth < 1100 ? 76 : 98);

/* ----- a good place to stand: where it hides no text ----- */
type Box = { l: number; r: number; t: number; b: number };
type Spot = Perch & { line?: number }; // line: the baseline of the letter it stands on

/** Every line of text on the page, in page coordinates. */
function textLines(): Box[] {
  const out: Box[] = [], range = document.createRange();
  const walk = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue?.trim()) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) out.push({ l: r.left + scrollX, r: r.right + scrollX, t: r.top + scrollY, b: r.bottom + scrollY });
  }
  return out;
}

/** How much text the owl would hide from here. The line it stands on does not count. */
function hides(text: Box[], { x, y, line }: Spot, size: number) {
  const half = size * 0.2, up = size * 1.2;
  let sum = 0;
  for (const b of text) {
    if (line && b.t < line && b.b > line) continue;
    sum += Math.max(0, Math.min(b.r, x + half) - Math.max(b.l, x - half)) * Math.max(0, Math.min(b.b, y) - Math.max(b.t, y - up));
  }
  return sum;
}

/** The first of these places that hides nothing, or else the one that hides least. */
function clearest(spots: Iterable<Spot>, text: Box[], size: number) {
  let best: Spot | null = null, least = Infinity;
  for (const s of spots) {
    const h = hides(text, s, size);
    if (h < 4) return s;
    if (h < least) { best = s; least = h; }
  }
  return best;
}

let pen: CanvasRenderingContext2D | null = null;
/** The tops of a title's letters, from the end of its first line back, then the lines below. Each is
    measured from the letter's real shape: the stem of an "h", the middle of an "o". */
function* letterTops(h: HTMLElement, size: number): Generator<Spot> {
  pen ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!pen) return;
  const ctx = pen, lines: { x: number; y: number; line: number; ch: string; font: string }[][] = [];
  const walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), range = document.createRange();
  let last = -Infinity;
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const style = getComputedStyle(n.parentElement ?? h);
    const font = ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    for (let i = 0; i < n.data.length; i++) {
      const ch = n.data[i];
      if (!/[\p{L}\p{N}]/u.test(ch)) continue; // not on a comma
      range.setStart(n, i); range.setEnd(n, i + 1);
      const box = range.getBoundingClientRect(), m = ctx.measureText(ch);
      // The text box starts at the font's ascent above the baseline; the letter at its own ascent.
      const baseline = box.top + (box.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
      if (baseline > last + 10) lines.push([]);
      last = baseline;
      lines[lines.length - 1].push({ x: box.left + scrollX, y: baseline - m.actualBoundingBoxAscent + scrollY, line: baseline + scrollY - 2, ch, font });
    }
  }
  for (const line of lines) for (const c of line.reverse()) {
    if (line.some((o) => o.y < c.y - 5 && Math.abs(o.x - c.x) < size * 0.3)) continue; // a taller letter stands beside it
    // Draw only the top of the letter and see where its ink is.
    ctx.font = c.font;
    const m = ctx.measureText(c.ch), w = Math.max(1, Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
    ctx.canvas.width = w; ctx.canvas.height = 5; ctx.font = c.font;
    ctx.fillText(c.ch, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
    const ink = ctx.getImageData(0, 0, w, 5).data;
    let sum = 0, at = 0;
    for (let i = 3; i < ink.length; i += 4) { sum += ink[i]; at += ink[i] * (((i - 3) / 4) % w); }
    yield { x: c.x - m.actualBoundingBoxLeft + (sum ? at / sum : w / 2), y: c.y + 2, line: c.line };
  }
}

/** Places along the top of a picture: the usual one first, then towards its corners. It stands on
    the edge, with its tail hidden behind the picture. */
function* alongTop(r: DOMRect, along: number): Generator<Spot> {
  for (const k of [along, 0.88, 0.12, 0.985, 0.015]) yield { x: r.left + r.width * k + scrollX, y: r.top + 1 + scrollY, ledge: { thick: Infinity, slope: 0 } };
}

// Where to stand on a thing is worked out again only when that thing has moved on the page.
const known = new WeakMap<HTMLElement, { key: string; perch: Perch | null }>();
function collect(size: number): Perch[] {
  const out: Perch[] = [];
  let text: Box[] | null = null;
  const add = (el: HTMLElement, r: DOMRect, spots: () => Iterable<Spot>) => {
    const key = [r.left + scrollX, r.top + scrollY, r.width, r.height, size].map(Math.round).join();
    let it = known.get(el);
    if (it?.key !== key) known.set(el, (it = { key, perch: clearest(spots(), (text ??= textLines()), size) }));
    if (it.perch) out.push(it.perch);
  };
  const range = document.createRange();
  document.querySelectorAll<HTMLElement>(TITLES).forEach((h) => { range.selectNodeContents(h); add(h, range.getBoundingClientRect(), () => letterTops(h, size)); });
  for (const [sel, along] of SPOTS) {
    document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      if (el.closest(".lightbox")) return;
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 30) return; // too small to hold an owl
      add(el, r, () => alongTop(r, along));
    });
  }
  return out.sort((a, b) => a.y - b.y);
}

export default function BlogOwl() {
  const pathname = usePathname();
  const off = pathname.startsWith("/blog/write");
  const [size, setSize] = useState(0);
  const owlRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);

  // Pick the owl's size for this screen, and again if the window crosses a size step.
  useEffect(() => {
    const pick = () => setSize(owlSize());
    pick();
    addEventListener("resize", pick);
    return () => removeEventListener("resize", pick);
  }, []);

  useEffect(() => {
    const owl = owlRef.current, hit = hitRef.current;
    if (off || !size || !owl || !hit) return;
    owl.classList.remove("on");
    let run: OwlRun | undefined;
    let cache: Perch[] = [];
    // Perches move as pictures load and the layout settles, so they are measured fresh, at most
    // once per frame.
    let stale = true;
    const perches = () => { if (stale) { cache = collect(size); stale = false; requestAnimationFrame(() => { stale = true; }); } return cache; };
    const band = () => ({ top: scrollY + 80, bottom: scrollY + innerHeight * 0.86 });

    const start = () => {
      if (!perches().length) return;
      run = hatchOwl({
        owl, hit, size,
        perches,
        choose: (list, current) => {
          const { top, bottom } = band();
          if (current >= 0 && list[current] && list[current].y > top + size * 0.6 && list[current].y < bottom) return current;
          const mid = scrollY + innerHeight * 0.45 + size * 0.4;
          let best = 0;
          for (let i = 1; i < list.length; i++) if (Math.abs(list[i].y - mid) < Math.abs(list[best].y - mid)) best = i;
          return best;
        },
        nearby: (list, current) => {
          const { top, bottom } = band();
          return list.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== current && p.y > top + size * 0.6 && p.y < bottom).map(({ i }) => i);
        },
        // It leaves towards the middle of the page, where there is room for its wings.
        side: (from) => (from.x > innerWidth / 2 ? -1 : 1),
      });
    };
    // Wait a frame so a new page's content is on screen.
    const t = requestAnimationFrame(start);

    // Re-seat the owl when things move: pictures loading, fonts, window size.
    let pending = 0;
    const moved = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; stale = true; if (run) run.refresh(); else start(); }); };
    const ro = new ResizeObserver(moved);
    ro.observe(document.body);
    document.addEventListener("load", moved, true);

    return () => {
      cancelAnimationFrame(t); cancelAnimationFrame(pending);
      ro.disconnect();
      document.removeEventListener("load", moved, true);
      run?.stop();
    };
  }, [off, size, pathname]);

  if (off || !size) return null;
  return (
    <div className="blog-owl" aria-hidden="true">
      <OwlSpot owlRef={owlRef} hitRef={hitRef} size={size} />
    </div>
  );
}

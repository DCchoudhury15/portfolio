"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { OWL_BOX, OWL_POSES, type OwlPose } from "@/lib/owlArt";
import { paintOwl, runOwl, type Perch } from "@/lib/owlRunner";

/* The snowy owl from the home page, on the blog. There is no tree here, so it perches on the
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

/** Owl size for the screen: smaller on tablets and phones. */
const owlScale = () => (innerWidth < 700 ? 0.25 : innerWidth < 1100 ? 0.34 : 0.44);

/** Where the owl's feet go on a title: on top of the last letter of its first line, measured
    from that letter's real shape, so it stands on an "s" as well as on a "k". */
let measure: CanvasRenderingContext2D | null = null;
function titlePerch(h: HTMLElement): Perch | undefined {
  const chars: { range: Range; ch: string; node: Text }[] = [];
  const walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    for (let i = 0; i < n.data.length; i++) {
      if (!n.data[i].trim()) continue;
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + 1);
      chars.push({ range: r, ch: n.data[i], node: n });
    }
  }
  if (!chars.length) return undefined;
  const firstTop = chars[0].range.getBoundingClientRect().top;
  let last = chars[0];
  for (const c of chars) if (Math.abs(c.range.getBoundingClientRect().top - firstTop) < 6) last = c;
  const box = last.range.getBoundingClientRect();
  const style = getComputedStyle(last.node.parentElement ?? h);
  measure ??= document.createElement("canvas").getContext("2d");
  if (!measure) return undefined;
  measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const m = measure.measureText(last.ch);
  // The text box's top is the font's ascent above the baseline; the letter's top is its own ascent above it.
  const baseline = box.top + (box.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
  return { x: box.left + box.width * 0.45 + scrollX, y: baseline - m.actualBoundingBoxAscent + 2 + scrollY };
}

function collect(): Perch[] {
  const out: Perch[] = [];
  document.querySelectorAll<HTMLElement>(TITLES).forEach((h) => { const p = titlePerch(h); if (p) out.push(p); });
  for (const [sel, along] of SPOTS) {
    document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      if (el.closest(".lightbox")) return;
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 30) return; // too small to hold an owl
      out.push({ x: r.left + r.width * along + scrollX, y: r.top + 3 + scrollY });
    });
  }
  return out.sort((a, b) => a.y - b.y);
}

export default function BlogOwl() {
  const pathname = usePathname();
  const off = pathname.startsWith("/blog/write");
  const [scale, setScale] = useState(0);
  const [frames, setFrames] = useState<Record<OwlPose, string> | null>(null);
  const owlRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);

  // Pick the owl's size for this screen, and again if the window crosses a size step.
  useEffect(() => {
    const pick = () => setScale(owlScale());
    pick();
    addEventListener("resize", pick);
    return () => removeEventListener("resize", pick);
  }, []);

  // Paint its poses once per size.
  useEffect(() => {
    if (!scale) return;
    const out = {} as Record<OwlPose, string>;
    for (const pose of OWL_POSES) out[pose] = paintOwl(pose, scale);
    setFrames(out);
  }, [scale]);

  useEffect(() => {
    const owl = owlRef.current, img = imgRef.current, hit = hitRef.current;
    if (off || !frames || !owl || !img || !hit) return;
    owl.classList.remove("on");
    let run: ReturnType<typeof runOwl> | undefined;
    let cache: Perch[] = [];
    // Perches move as pictures load and the layout settles, so they are measured fresh, at most
    // once per frame.
    let stale = true;
    const perches = () => { if (stale) { cache = collect(); stale = false; requestAnimationFrame(() => { stale = true; }); } return cache; };
    const band = () => ({ top: scrollY + 80, bottom: scrollY + innerHeight * 0.86 });

    const start = () => {
      if (!perches().length) return;
      run = runOwl({
        owl, img, hit, frames, scale,
        perches,
        choose: (list, current) => {
          const { top, bottom } = band();
          if (current >= 0 && list[current] && list[current].y > top + 40 && list[current].y < bottom) return current;
          const mid = scrollY + innerHeight * 0.45;
          let best = 0;
          for (let i = 1; i < list.length; i++) if (Math.abs(list[i].y - mid) < Math.abs(list[best].y - mid)) best = i;
          return best;
        },
        nearby: (list, current) => {
          const { top, bottom } = band();
          return list.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== current && p.y > top + 40 && p.y < bottom).map(({ i }) => i);
        },
        // A flight arcs up over the page and drops onto the next perch.
        swoop: (x0, y0, x2, y2) => ({
          x: (x0 + x2) / 2 + (x2 > x0 ? -60 : 60),
          y: Math.min(y0, y2) - 70 - Math.min(140, Math.hypot(x2 - x0, y2 - y0) * 0.12),
        }),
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
  }, [off, frames, scale, pathname]);

  if (off || !frames) return null;
  return (
    <div className="blog-owl" aria-hidden="true">
      <div className="owl" ref={owlRef} style={{ width: OWL_BOX.w * scale, height: OWL_BOX.h * scale }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={frames.perch} width={OWL_BOX.w * scale} height={OWL_BOX.h * scale} alt="" />
        <button
          ref={hitRef}
          className="owl-hit"
          tabIndex={-1}
          aria-label="Owl"
          style={{ left: 200 * scale, top: 90 * scale, width: 120 * scale, height: 220 * scale }}
        />
      </div>
    </div>
  );
}

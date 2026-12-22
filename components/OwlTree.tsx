"use client";

import { useEffect, useRef, useState } from "react";
import { hatchOwl, type Perch } from "@/lib/owlRunner";
import OwlSpot from "@/components/OwlSpot";

/**
 * A tall pine down the right side of the page, starting where the hero ends, and a white horned owl
 * that lives in it. As you scroll, the owl flies down (or back up) to the branch nearest the middle of
 * the screen and perches there.
 *
 * The tree is a spruce seen at night: a ragged near-black silhouette that blends into the dark
 * sky, like the mountains behind the page. It is painted once, then cut into strips so the needles
 * can sway. On
 * phones and tablets the tree and owl are drawn smaller, in a narrow strip at the right edge.
 */

const W = 220; // width of the tree strip, in CSS pixels
const TX = W - 40; // centre of the trunk
const CROWN = 240; // height of the crown at the top
const GAP = 235; // usual space between the branches the owl uses
const PERCH_T = 0.5; // how far out along a branch the owl sits
// Sizes for wide screens, and a smaller tree and owl for phones and tablets (under 1100px), where
// they sit in a narrow strip at the right edge: k scales the whole tree, and owl is the owl's height
// in CSS pixels, from its feet to the top of its head.
type Size = { k: number; owl: number };
const WIDE: Size = { k: 1, owl: 136 };
const SMALL: Size = { k: 0.32, owl: 60 };
const BAND = 288; // height of each strip of the tree, in CSS pixels; each strip of needles sways on its own

// A small seeded random generator, so the tree is the same on every visit.
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Paints a spruce like one seen against the night sky: a ragged, uneven outline of drooping,
 * clumpy branches that sag at the tips, a thin spire at the top, and needles in near-black
 * greens. The wood goes on one canvas and the needles on another (the needles sway). Returns
 * where the owl can perch, and the branches it sits on.
 */
function paintTree(wood: CanvasRenderingContext2D, ctx: CanvasRenderingContext2D, height: number) {
  const r = rng(1729);
  // Needles are collected into a few paths, one per shade, and stroked at the end: far faster
  // than stroking each of the many thousand needles on its own.
  const shades = [new Path2D(), new Path2D(), new Path2D()];
  // The owl's branches, painted on their own over the needles so you can see what it stands on.
  const limbs: Limb[] = [];

  // Fuzz of needles along a twig from (x, y), heading `ang`, `len` long. Needles point forward and
  // out to both sides, and hang a little; the upper side gets the lighter shade.
  const twig = (x: number, y: number, ang: number, len: number, sag: number, clearTop = -1) => {
    const steps = Math.max(2, Math.round(len / 2.2));
    let px = x, py = y;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, a = ang + sag * t; // the twig bends down towards its tip
      px = x + Math.cos(ang) * len * t; py = y + Math.sin(ang) * len * t + sag * len * t * t * 0.5;
      const thick = 1 - t * 0.55;
      for (let n = 0; n < 3; n++) {
        const up = n === 0;
        if (up && clearTop >= 0 && Math.abs(t - clearTop) < 0.12) continue; // a clear spot for the owl's feet
        const side = up ? -1 : 1;
        const na = a + side * (0.7 + r() * 0.8) + (r() - 0.5) * 0.4 + (up ? 0 : 0.25);
        const nl = (4 + r() * 6) * thick;
        const path = shades[up ? 2 : n === 1 ? 1 : 0];
        path.moveTo(px, py); path.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl);
      }
    }
    return { x: px, y: py };
  };

  // A branch out of the trunk at height y, to the left (dir -1) or right (dir 1): a sagging main
  // twig with side twigs that get shorter towards the tip, all furred with needles.
  const branch = (y: number, len: number, dir: number, perch = false) => {
    const ang = dir < 0 ? Math.PI - (perch ? 0.08 : 0.12 + r() * 0.35) : (0.1 + r() * 0.35);
    const sag = perch ? 0.12 : 0.35 + r() * 0.55;
    const x0 = TX + dir * 4;
    // The woody limb, mostly hidden under the needles.
    wood.strokeStyle = "#0a0705"; wood.lineWidth = perch ? 3.2 : 2; wood.lineCap = "round";
    wood.beginPath(); wood.moveTo(x0, y);
    for (let t = 0.1; t <= 1.001; t += 0.1) wood.lineTo(x0 + Math.cos(ang) * len * t, y + Math.sin(ang) * len * t + sag * len * t * t * 0.5);
    wood.stroke();
    if (perch) {
      const pts: { x: number; y: number }[] = [];
      for (let t = 0; t <= 0.86; t += 0.02) pts.push({ x: x0 + Math.cos(ang) * len * t, y: y + Math.sin(ang) * len * t + sag * len * t * t * 0.5 });
      limbs.push(pts);
    }
    twig(x0, y, ang, len, sag, perch ? PERCH_T : -1);
    for (let t = 0.15; t < 0.95; t += 0.13 + r() * 0.12) {
      const bx = x0 + Math.cos(ang) * len * t, by = y + Math.sin(ang) * len * t + sag * len * t * t * 0.5;
      const sl = len * (0.22 + r() * 0.25) * (1 - t * 0.6);
      // Side twigs fan forward and droop, one above and one below the main twig.
      if (!(perch && Math.abs(t - PERCH_T) < 0.15)) twig(bx, by, ang - dir * (0.4 + r() * 0.5), sl, 0.4);
      twig(bx, by, ang + dir * (0.5 + r() * 0.3), sl * 1.1, 0.5);
    }
  };

  // The trunk: dark bark, tapering to the spire, mostly hidden by branches.
  wood.fillStyle = "#080504";
  wood.beginPath();
  wood.moveTo(TX - 1.5, 0); wood.lineTo(TX + 1.5, 0); wood.lineTo(TX + 9, CROWN + 300); wood.lineTo(TX + 10, height);
  wood.lineTo(TX - 10, height); wood.lineTo(TX - 9, CROWN + 300);
  wood.closePath(); wood.fill();

  // The spire: a thin leader with small upturned tufts.
  for (let y = 2; y < 40; y += 5) {
    twig(TX, y, -Math.PI / 2 - 0.9 - r() * 0.4, 5 + y * 0.25, 0.3);
    twig(TX, y, -Math.PI / 2 + 0.9 + r() * 0.4, 5 + y * 0.25, 0.3);
  }

  // Branches all the way down, close together and uneven: the outline widens like a cone near the
  // top and then stays ragged, with the odd short or missing branch leaving a gap.
  const perchYs: number[] = [];
  for (let y = CROWN + 90 + r() * 30; y < height - 150; y += GAP * (0.85 + 0.3 * r())) perchYs.push(y);
  const nearPerch = (y: number) => perchYs.some((p) => Math.abs(p - y) < 14);
  for (let y = 30; y < height - 10; y += 11 + r() * 16) {
    if (nearPerch(y)) continue;
    const cone = Math.min(1, y / (CROWN + 80));
    const roll = r();
    // Branch lengths vary a lot, so the outline is ragged, with clumps and gaps of sky between them.
    const len = (roll < 0.18 ? 0.3 : roll < 0.4 ? 0.6 : 0.85 + r() * 0.6) * (14 + 120 * cone);
    branch(y, len, -1);
    if (r() < 0.55) branch(y + 3, len * (0.25 + r() * 0.15), 1);
  }

  // The owl's branches: long, level and strong.
  const perches: Perch[] = [];
  for (const y of perchYs) {
    const len = 118 + r() * 30;
    branch(y, len, -1, true);
    const ang = Math.PI - 0.08, sag = 0.12, x0 = TX - 4;
    const y1 = y + Math.sin(ang) * len * PERCH_T + sag * len * PERCH_T * PERCH_T * 0.5, thick = limbWidth(PERCH_T);
    perches.push({ x: x0 + Math.cos(ang) * len * PERCH_T, y: y1 - thick * 0.42, ledge: { thick, slope: Math.tan(Math.PI - ang) + sag * PERCH_T } });
  }

  // Needles, darkest first; the lighter shade only on top, where a little moonlight falls.
  ctx.lineCap = "round"; ctx.lineWidth = 1.3;
  ["#030403", "#040504", "#060907"].forEach((colour, i) => { ctx.strokeStyle = colour; ctx.stroke(shades[i]); });
  return { perches, limbs };
}

type Limb = { x: number; y: number }[];
// How thick one of the owl's branches is, from the trunk (0) to its tip (1).
const limbWidth = (t: number) => 12.5 - 8.5 * t;

/** Paints one of the owl's branches on a small canvas of its own, which keeps still in the wind:
    dark bark, thinner towards the tip, with a little moonlight along the top. */
function paintLimb(pts: Limb, size: Size, dpr: number) {
  const r = rng(Math.round(pts[0].y)), pad = 10;
  const left = Math.min(...pts.map((p) => p.x)) - pad, top = Math.min(...pts.map((p) => p.y)) - pad;
  const w = Math.max(...pts.map((p) => p.x)) + pad - left, h = Math.max(...pts.map((p) => p.y)) + pad - top;
  const c = document.createElement("canvas"), k = size.k * dpr * 1.5;
  c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
  c.className = "limb";
  Object.assign(c.style, { left: `${left * size.k}px`, top: `${top * size.k}px`, width: `${w * size.k}px`, height: `${h * size.k}px` });
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k); ctx.translate(-left, -top);
  // The outline: two uneven edges, with a knot here and there.
  const wide = pts.map((_, i) => limbWidth((i / (pts.length - 1)) * 0.86) * (0.92 + 0.16 * r()) + (r() < 0.08 ? 1.6 : 0));
  const edge = (i: number, side: number, inset = 0) => pts[i].y + side * (wide[i] / 2 - inset);
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, edge(i, -1)) : ctx.moveTo(p.x, edge(i, -1))));
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x, edge(i, 1));
  ctx.closePath();
  ctx.fillStyle = "#120c08"; ctx.fill(); ctx.save(); ctx.clip();
  // Bark: long grooves, and moonlight that catches the upper edge.
  ctx.lineCap = "round";
  for (let n = 0; n < 46; n++) {
    const i = Math.floor(r() * (pts.length - 6)), at = r() * 2 - 1, long = 2 + Math.floor(r() * 5);
    ctx.strokeStyle = r() < 0.55 ? "rgba(4,3,2,.75)" : `rgba(74,57,43,${0.12 + 0.34 * Math.max(0, -at)})`; ctx.lineWidth = 0.5 + r() * 0.7;
    ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y + (at * wide[i]) / 2.2); ctx.lineTo(pts[i + long].x, pts[i + long].y + (at * wide[i + long]) / 2.2); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(104,84,66,.62)"; ctx.lineWidth = 1.1;
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, edge(i, -1, 0.5)) : ctx.moveTo(p.x, edge(i, -1, 0.5)))); ctx.stroke();
  ctx.restore();
  return c;
}

/** Cuts one painted layer into strips, so each strip of needles can sway on its own. */
function strips(src: HTMLCanvasElement, cssWidth: number, cssHeight: number, dpr: number, sway: boolean) {
  const bands: HTMLCanvasElement[] = [];
  const w = src.width;
  for (let y = 0; y < cssHeight; y += BAND) {
    const hCss = Math.min(BAND, cssHeight - y), sy = Math.round(y * dpr), h = Math.round(hCss * dpr);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    // Drawn with a slight blur, so the needles read as soft clumps rather than sharp bristles. The
    // slice is a little taller than the strip, so the blur has real neighbours at its edges.
    const m = Math.round(6 * dpr);
    if ("filter" in ctx) ctx.filter = `blur(${(0.9 * dpr).toFixed(1)}px)`;
    ctx.drawImage(src, 0, sy - m, w, h + 2 * m, 0, -m, w, h + 2 * m);
    ctx.filter = "none";
    c.className = sway ? "band" : "wood";
    c.dataset.y = String(y);
    c.dataset.i = String(y / BAND);
    Object.assign(c.style, { top: `${y}px`, width: `${cssWidth}px`, height: `${hCss}px` });
    bands.push(c);
  }
  return bands;
}

export default function OwlTree() {
  const [tree, setTree] = useState<{ top: number; height: number; size: Size; strips: HTMLCanvasElement[]; perches: Perch[] } | null>(null);
  const owlRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);

  // Put the tree's strips on the page.
  useEffect(() => {
    const art = artRef.current;
    if (tree && art) art.replaceChildren(...tree.strips);
  }, [tree]);

  // The needles blow in the wind while you scroll: each band sways a little behind the one above,
  // harder the faster you scroll, then settles. The trunk and branches stay still.
  useEffect(() => {
    const root = treeRef.current;
    if (!tree || !root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bands = [...root.querySelectorAll<HTMLElement>(".band")];
    let wind = 0, t = 0, raf = 0, lastY = scrollY, lastT = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      t += dt; wind *= Math.pow(0.25, dt);
      const top = scrollY - tree.top - 200, bottom = scrollY - tree.top + innerHeight + 200;
      for (const el of bands) {
        const y = Number(el.dataset.y), i = Number(el.dataset.i);
        if (y + BAND < top || y > bottom) continue;
        const phase = t * 4.2 - i * 0.55;
        el.style.transform = `translateX(${(-wind * (0.6 + 0.4 * Math.sin(phase)) * 5).toFixed(2)}px) skewX(${(wind * Math.sin(phase + 0.8) * 4).toFixed(2)}deg)`;
      }
      raf = wind > 0.01 ? requestAnimationFrame(step) : 0;
      if (!raf) for (const el of bands) el.style.transform = "";
    };
    const onScroll = () => {
      const dy = Math.abs(scrollY - lastY); lastY = scrollY;
      wind = Math.min(1.4, wind + dy / 260);
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(step); }
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", onScroll); };
  }, [tree]);

  // The tree runs from the bottom of the hero to the end of the page content.
  useEffect(() => {
    const main = document.querySelector("main"), hero = document.querySelector(".hero");
    if (!main) return;
    let last = "";
    const build = () => {
      const size = innerWidth < 1100 ? SMALL : WIDE;
      const top = Math.round(hero ? hero.getBoundingClientRect().bottom + scrollY : 0);
      const height = Math.round(main.getBoundingClientRect().bottom + scrollY) - top;
      if (height < 400 || `${top}:${height}:${size.k}` === last) return;
      last = `${top}:${height}:${size.k}`;
      // Paint at full size, scaled down to fit the strip, sharp on high-density screens.
      const dpr = Math.min(2, devicePixelRatio || 1);
      const width = Math.round(W * size.k);
      const layer = () => {
        const c = document.createElement("canvas");
        c.width = Math.round(width * dpr); c.height = Math.round(height * dpr);
        const ctx = c.getContext("2d")!;
        ctx.scale(size.k * dpr, size.k * dpr);
        return { c, ctx };
      };
      const wood = layer(), needles = layer();
      const { perches: spots, limbs } = paintTree(wood.ctx, needles.ctx, height / size.k);
      const perches = spots.map((p) => ({ x: p.x * size.k, y: p.y * size.k, ledge: p.ledge && { thick: p.ledge.thick * size.k, slope: p.ledge.slope } }));
      const art = [...strips(wood.c, width, height, dpr, false), ...strips(needles.c, width, height, dpr, true), ...limbs.map((l) => paintLimb(l, size, dpr))];
      setTree({ top, height, size, strips: art, perches });
    };
    build();
    const ro = new ResizeObserver(build);
    ro.observe(main);
    addEventListener("resize", build);
    return () => { ro.disconnect(); removeEventListener("resize", build); };
  }, []);

  // The owl lives on the branches: it stays put while its branch is comfortably on screen,
  // otherwise it flies to the branch nearest the middle of the screen, swooping out from the tree.
  useEffect(() => {
    const owl = owlRef.current, hit = hitRef.current;
    if (!tree || !owl || !hit || !tree.perches.length) return;
    const tall = tree.size.owl;
    const run = hatchOwl({
      owl, hit, size: tall,
      perches: () => tree.perches,
      choose: (perches, current) => {
        const top = scrollY - tree.top, h = innerHeight;
        if (current >= 0) {
          const py = perches[current].y;
          if (py > top + Math.max(h * 0.22, 70 + tall * 1.2) && py < top + h * 0.84) return current;
        }
        const mid = top + h * 0.5 + tall * 0.45; // the branch is at its feet, so the owl itself is in the middle
        let best = 0;
        for (let i = 1; i < perches.length; i++) if (Math.abs(perches[i].y - mid) < Math.abs(perches[best].y - mid)) best = i;
        return best;
      },
      nearby: (perches, current) => {
        const top = scrollY - tree.top, h = innerHeight;
        return perches.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== current && p.y > top + tall * 1.1 && p.y < top + h * 0.9).map(({ i }) => i);
      },
      side: () => -1, // always out over the page, away from the trunk
    });
    return run.stop;
  }, [tree]);

  if (!tree) return null;
  return (
    <div className="owl-tree" ref={treeRef} style={{ top: tree.top, height: tree.height, width: Math.round(W * tree.size.k) }} aria-hidden="true">
      <div className="tree-art" ref={artRef} />
      <OwlSpot owlRef={owlRef} hitRef={hitRef} size={tree.size.owl} />
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { drawOwl, OWL_BOX, OWL_POSES, type OwlPose } from "@/lib/owlArt";
import { playOwl, type OwlCall } from "@/lib/hoot";

/**
 * A tall pine down the right side of the page, drawn in fine ASCII characters like an engraving,
 * starting where the hero ends, and a snowy owl that lives in it. As you scroll, the owl flies
 * down (or back up) to the branch nearest the middle of the screen and perches there.
 *
 * The pine is first painted with shading on a hidden canvas, then each small cell of it becomes
 * one character: denser characters where the paint is brighter, in a dark brown or dark green
 * tint taken from the paint underneath. On phones and tablets the tree and owl are drawn
 * smaller, in a narrow strip at the right edge.
 */

const W = 220; // width of the tree strip, in CSS pixels
const FONT = 7, LINE = 8; // character size and row height, in CSS pixels
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const RAMP = " .,:;-=+*#%@"; // from faint to dense
const TX = W - 40; // centre of the trunk
const CROWN = 240; // height of the crown at the top
const GAP = 235; // usual space between the branches the owl uses
const PERCH_T = 0.5; // how far out along a branch the owl sits
// The owl is painted at OWL_SCALE CSS pixels per unit of its drawing box; its feet are at the bottom middle.
// Sizes for wide screens, and a smaller tree and owl for phones and tablets (under 1100px), where
// they sit in a narrow strip at the right edge: k scales the whole tree, font and line are the
// character size and row height, and owl is the owl's CSS pixels per unit of its drawing box.
// owlFont and owlLine are the (finer) character size and row height the owl is drawn in.
type Size = { k: number; font: number; line: number; owl: number; owlFont: number; owlLine: number };
const WIDE: Size = { k: 1, font: FONT, line: LINE, owl: 0.56, owlFont: 4, owlLine: 4 };
const SMALL: Size = { k: 0.32, font: 4, line: 5, owl: 0.23, owlFont: 3, owlLine: 3 };
const BAND = 36; // rows of needles that sway together in the wind
const GREENS = 3; // the last three tints are the needles

// The tints, darkest first: blackish browns for the wood, near-black greens for the needles.
const TINTS = ["#4c3727", "#70523a", "#987454", "#2a4d33", "#3e6c47", "#5b9465"];

type Perch = { x: number; y: number };
// The owl's body inside its drawing box, the part that answers clicks.
const OWL_HIT = { x: 200, y: 90, w: 120, h: 220 }; // in pixels, relative to the top of the tree

// A small seeded random generator, so the tree is the same on every visit.
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Paints the shaded pine and returns where the owl can perch. */
function paintTree(ctx: CanvasRenderingContext2D, height: number) {
  const r = rng(1729);

  // A drooping bough of needles hanging from (px, py), lit from the upper left.
  const bough = (px: number, py: number, size: number) => {
    const drop = (30 + r() * 24) * size, spread = 26 * size;
    const g = ctx.createLinearGradient(px, py - 4, px, py + drop);
    g.addColorStop(0, "#5f8a55"); g.addColorStop(0.45, "#2f5233"); g.addColorStop(1, "#0b170e");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(px + spread, py - 4);
    ctx.bezierCurveTo(px + spread * 0.6, py + drop * 0.7, px - spread * 0.2, py + drop, px - spread * 1.1, py + drop * 0.85);
    ctx.bezierCurveTo(px - spread * 0.7, py + drop * 0.4, px - spread * 0.4, py + 2, px - spread * 0.2, py - 3);
    ctx.closePath(); ctx.fill();
    ctx.lineCap = "round";
    for (let k = 0; k < 26; k++) {
      const ang = Math.PI * (0.3 + 0.75 * r()), len = (14 + r() * 24) * size;
      const sx = px + (r() - 0.5) * 14 * size, sy = py + r() * drop * 0.6;
      ctx.strokeStyle = r() < 0.15 ? "#6b4b30" : r() < 0.5 ? "#7da86f" : "#3c6640";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); ctx.stroke();
    }
  };

  // A branch: a tapering limb out from the trunk with boughs hanging all along it.
  const branch = (y: number, len: number, droop: number, perch: boolean) => {
    const x1 = TX - 14 - len, y1 = y + droop;
    const g = ctx.createLinearGradient(0, y - 8, 0, y + 10);
    g.addColorStop(0, "#8a6646"); g.addColorStop(1, "#2a1b11");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(TX - 14, y - 8);
    ctx.quadraticCurveTo(TX - 14 - len * 0.5, y - 6, x1, y1 - 1.5);
    ctx.lineTo(x1, y1 + 1.5);
    ctx.quadraticCurveTo(TX - 14 - len * 0.5, y + 8, TX - 14, y + 10);
    ctx.closePath(); ctx.fill();
    for (let t = 0.05; t <= 1.04; t += 0.07) {
      if (perch && Math.abs(t - PERCH_T) < 0.1) continue; // leave the owl's spot clear on top
      bough(TX - 14 - len * t, y + droop * t, (1.1 - 0.55 * t) * (perch ? 1 : 0.8));
    }
  };

  // The trunk, rounded by its shading, with deep grooves in the bark.
  const tg = ctx.createLinearGradient(TX - 28, 0, TX + 28, 0);
  tg.addColorStop(0, "#140d08"); tg.addColorStop(0.3, "#7a5a3e"); tg.addColorStop(0.55, "#5a402b"); tg.addColorStop(1, "#110a06");
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.moveTo(TX - 6, 0); ctx.lineTo(TX + 6, 0); ctx.lineTo(TX + 28, CROWN + 400); ctx.lineTo(TX + 28, height); ctx.lineTo(TX - 28, height); ctx.lineTo(TX - 28, CROWN + 400);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#0d0805"; ctx.lineWidth = 2;
  for (let k = 0; k < 10; k++) {
    let x = TX - 24 + k * 5.3;
    ctx.beginPath(); ctx.moveTo(x, CROWN);
    for (let y = CROWN; y <= height; y += 30) { x += (r() - 0.5) * 3; ctx.lineTo(x, y); }
    ctx.stroke();
  }

  // The crown: tiers of boughs widening from a point at the top.
  for (let y = 4; y < CROWN + 40; y += 24) {
    const reach = 6 + y * 0.38;
    for (let x = TX + 10; x > TX - reach; x -= 22) bough(x, y, 0.35 + y / (CROWN * 2.4));
  }

  const perches: Perch[] = [];
  for (let y = CROWN + 90 + r() * 30; y < height - 150; y += GAP * (0.85 + 0.3 * r())) {
    const len = 100 + r() * 35, droop = 12 + r() * 16;
    // A smaller branch between this one and the next, drawn first so it sits behind.
    branch(y + GAP / 2 + (r() - 0.5) * 30, 60 + r() * 30, 10 + r() * 10, false);
    branch(y, len, droop, true);
    perches.push({ x: TX - 14 - len * PERCH_T, y: y - 7 + (droop + 6) * PERCH_T });
  }
  // Tufts of needles on the side of the trunk, so it looks full.
  for (let y = CROWN + 40; y < height; y += 34 + r() * 30) bough(TX - 24, y, 0.45);
  return perches;
}

/** Turns the painting into characters: one block of text per tint, all laid exactly on top of each other. */
function toAscii(ctx: CanvasRenderingContext2D, width: number, height: number, cw: number, line: number) {
  const cols = Math.floor(width / cw), rows = Math.floor(height / line);
  const px = ctx.getImageData(0, 0, width, height).data;
  const layers = TINTS.map(() => Array.from({ length: rows }, () => new Array<string>(cols).fill(" ")));
  for (let row = 0; row < rows; row++) {
    const y0 = row * line, y1 = y0 + line;
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor(col * cw), x1 = Math.floor((col + 1) * cw);
      let R = 0, G = 0, B = 0, A = 0, n = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x++) {
        const o = (y * width + x) * 4, a = px[o + 3] / 255;
        R += px[o] * a; G += px[o + 1] * a; B += px[o + 2] * a; A += a; n++;
      }
      const cover = A / n;
      if (cover < 0.12) continue;
      R /= A; G /= A; B /= A;
      const lum = (0.3 * R + 0.59 * G + 0.11 * B) / 255;
      const v = Math.min(1, cover * (0.25 + 1.5 * lum));
      const ch = RAMP[Math.max(1, Math.round(v * (RAMP.length - 1)))];
      const level = lum < 0.12 ? 0 : lum < 0.26 ? 1 : 2;
      layers[(G > R * 1.08 ? 3 : 0) + level][row][col] = ch;
    }
  }
  // Wood is one block per tint. Needles are cut into bands, so each band can sway on its own.
  return layers.map((rowsOf, i) => {
    const lines = rowsOf.map((line) => line.join(""));
    if (i < TINTS.length - GREENS) return [lines.join("\n")];
    const bands: string[] = [];
    for (let b = 0; b < lines.length; b += BAND) bands.push(lines.slice(b, b + BAND).join("\n"));
    return bands;
  });
}

/**
 * Paints one pose of the owl, then redraws it in characters like the tree: dense characters in
 * white where the feathers are bright, sparse grey ones for the dark spots, and gold for the eyes.
 * Returns it as an image, drawn at twice the size for sharp text on high-density screens.
 */
function asciiOwl(pose: OwlPose, size: Size) {
  const S = 2, scale = size.owl * S;
  const w = Math.round(OWL_BOX.w * scale), h = Math.round(OWL_BOX.h * scale);
  const paint = document.createElement("canvas");
  paint.width = w; paint.height = h;
  const pc = paint.getContext("2d", { willReadFrequently: true })!;
  pc.scale(scale, scale);
  drawOwl(pc, pose);
  const px = pc.getImageData(0, 0, w, h).data;

  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const oc = out.getContext("2d")!;
  oc.scale(S, S);
  oc.font = `${size.owlFont}px ${MONO}`;
  oc.textBaseline = "top";
  const cw = oc.measureText("M").width || size.owlFont * 0.6, line = size.owlLine;
  const cols = Math.floor(w / S / cw), rows = Math.floor(h / S / line);
  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor(row * line * S), y1 = Math.floor((row + 1) * line * S);
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor(col * cw * S), x1 = Math.floor((col + 1) * cw * S);
      let R = 0, G = 0, B = 0, A = 0, n = 0, yellow = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const o = (y * w + x) * 4, a = px[o + 3] / 255;
        R += px[o] * a; G += px[o + 1] * a; B += px[o + 2] * a; A += a; n++;
        if (px[o] > 150 && px[o] - px[o + 2] > 90) yellow++;
      }
      const cover = A / n;
      if (cover < 0.15) continue;
      R /= A; G /= A; B /= A;
      const lum = (0.3 * R + 0.59 * G + 0.11 * B) / 255;
      const gold = yellow / n > 0.18; // the irises
      const v = gold ? 1 : Math.min(1, cover * (0.1 + 1.05 * lum * lum));
      const ch = RAMP[Math.max(1, Math.round(v * (RAMP.length - 1)))];
      // Brighten the paint a little so the characters glow against the night.
      const lift = (c: number) => Math.round(Math.min(255, 185 + c * 0.75));
      oc.fillStyle = gold ? "#ffc53a" : `rgb(${lift(R)},${lift(G)},${lift(B)})`;
      // Drawn twice: the thin glyphs stay thin but their soft edges come out solid white, not grey.
      oc.fillText(ch, col * cw, row * line);
      if (!gold) oc.fillText(ch, col * cw, row * line);
    }
  }
  return out.toDataURL("image/png");
}

export default function OwlTree() {
  const [tree, setTree] = useState<{ top: number; height: number; size: Size; layers: string[][]; perches: Perch[] } | null>(null);
  const [frames, setFrames] = useState<Record<OwlPose, string> | null>(null);
  const owlRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);

  // Draw the owl's poses in characters once for each tree size.
  const owlSize = tree?.size;
  useEffect(() => {
    if (!owlSize) return;
    const out = {} as Record<OwlPose, string>;
    for (const pose of OWL_POSES) out[pose] = asciiOwl(pose, owlSize);
    setFrames(out);
  }, [owlSize]);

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
        if (y + BAND * tree.size.line < top || y > bottom) continue;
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
    const mono = document.createElement("canvas").getContext("2d")!;
    let last = "";
    const build = () => {
      const size = innerWidth < 1100 ? SMALL : WIDE;
      const top = Math.round(hero ? hero.getBoundingClientRect().bottom + scrollY : 0);
      const height = Math.round(main.getBoundingClientRect().bottom + scrollY) - top;
      if (height < 400 || `${top}:${height}:${size.k}` === last) return;
      last = `${top}:${height}:${size.k}`;
      mono.font = `${size.font}px ${MONO}`;
      const cw = mono.measureText("M").width || size.font * 0.6;
      // Paint at full size, scaled down to fit the strip.
      const width = Math.round(W * size.k);
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.scale(size.k, size.k);
      const perches = paintTree(ctx, height / size.k).map((p) => ({ x: p.x * size.k, y: p.y * size.k }));
      setTree({ top, height, size, layers: toAscii(ctx, width, height, cw, size.line), perches });
    };
    build();
    const ro = new ResizeObserver(build);
    ro.observe(main);
    addEventListener("resize", build);
    return () => { ro.disconnect(); removeEventListener("resize", build); };
  }, []);

  useEffect(() => {
    const owl = owlRef.current, img = imgRef.current, hit = hitRef.current;
    if (!tree || !owl || !img || !hit || !tree.perches.length) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { perches } = tree;

    let x = 0, y = 0, current = -1, raf = 0;
    const { k, owl: scale } = tree.size;
    const place = () => { owl.style.transform = `translate3d(${x - (OWL_BOX.w * scale) / 2}px, ${y - OWL_BOX.feetY * scale}px, 0)`; };
    // Wingbeats while flying. While perched, the owl does what owls do every few seconds: blinks,
    // glances left or right, cocks its head, or preens its shoulder feathers.
    let flap = 0, idle = 0;
    const show = (pose: OwlPose) => { if (frames) img.src = frames[pose]; };
    const play = (steps: [OwlPose, number][], then: () => void) => {
      const [pose, ms] = steps[0];
      show(pose);
      idle = window.setTimeout(() => (steps.length > 1 ? play(steps.slice(1), then) : then()), ms);
    };
    const nextIdle = () => {
      idle = window.setTimeout(() => {
        const v = Math.random(), side: OwlPose = Math.random() < 0.5 ? "lookL" : "lookR", other: OwlPose = side === "lookL" ? "lookR" : "lookL";
        const nibble: [OwlPose, number][] = [];
        for (let k = 0; k < 8; k++) nibble.push([k % 2 ? "preen2" : "preen1", 140 + Math.random() * 120]);
        const routine: [OwlPose, number][] =
          v < 0.3 ? [["blink", 150]] :
          v < 0.55 ? [[side, 900 + Math.random() * 700], ["perch", 250]] :
          v < 0.7 ? [[side, 800], ["perch", 200], [other, 900], ["perch", 200]] :
          v < 0.82 ? [["tilt", 1100], ["perch", 200]] :
          [...nibble, ["perch", 300], ["blink", 150]];
        play(routine, () => { show("perch"); nextIdle(); });
      }, 2200 + Math.random() * 2600);
    };
    const startFlap = () => {
      clearTimeout(idle);
      clearInterval(flap);
      const beat: OwlPose[] = ["mid", "up", "mid", "down"];
      let k = 0;
      show("up");
      flap = window.setInterval(() => show(beat[k++ % beat.length]), 110);
    };
    const stopFlap = () => { clearInterval(flap); show("perch"); if (!reduced) nextIdle(); };
    if (!reduced) nextIdle();

    // The branch the owl should be on: stay put while its branch is comfortably on screen,
    // otherwise go to the branch nearest the middle of the screen.
    const choose = () => {
      const top = scrollY - tree.top, h = innerHeight;
      if (current >= 0) {
        const py = perches[current].y;
        if (py > top + h * 0.22 && py < top + h * 0.8) return current;
      }
      const mid = top + h * 0.5;
      let best = 0;
      for (let i = 1; i < perches.length; i++) if (Math.abs(perches[i].y - mid) < Math.abs(perches[best].y - mid)) best = i;
      return best;
    };

    const flyTo = (i: number) => {
      current = i;
      const b = perches[i];
      if (reduced) { x = b.x; y = b.y; place(); return; }
      cancelAnimationFrame(raf);
      const x0 = x, y0 = y, x2 = b.x, y2 = b.y;
      // Swoop out from the tree into open air, then glide back in to the branch.
      const cx = Math.min(x0, x2) - (90 + Math.min(80, Math.abs(y2 - y0) * 0.08)) * k, cy = (y0 + y2) / 2 - 30 * k;
      const dur = Math.min(1800, 700 + Math.abs(y2 - y0) * 0.45);
      const start = performance.now();
      owl.classList.add("flying");
      startFlap();
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x2;
        y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y2;
        place();
        if (p < 1) raf = requestAnimationFrame(step);
        else { raf = 0; owl.classList.remove("flying"); stopFlap(); }
      };
      raf = requestAnimationFrame(step);
    };

    // Start already perched, with no flight.
    current = choose();
    x = perches[current].x; y = perches[current].y;
    place();
    owl.classList.add("on");

    const onScroll = () => { const next = choose(); if (next !== current) flyTo(next); };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);

    // Clicking the owl: it gives a startled squash and hoots, swivels its head with a great horned
    // owl's call, puffs up and clacks its bill, or calls "ke-wick!" and flies to another branch.
    // Each click picks a different reaction from the last one.
    const settle = () => { show("perch"); if (!reduced) nextIdle(); };
    let last = -1;
    const onClick = () => {
      if (raf) return; // already flying
      let pick = Math.floor(Math.random() * 4);
      if (pick === last) pick = (pick + 1) % 4;
      last = pick;
      clearTimeout(idle);
      const calls: OwlCall[] = ["hoot", "horned", "clack", "kewick"];
      playOwl(calls[pick]);
      if (reduced) return;
      if (pick === 0) {
        img.animate([{ transform: "scale(1)" }, { transform: "scale(1.06, .95)" }, { transform: "scale(.97, 1.04)" }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" });
        play([["blink", 120], ["perch", 200], ["tilt", 600]], settle);
      } else if (pick === 1) {
        play([["lookL", 320], ["perch", 110], ["lookR", 320], ["perch", 110], ["lookL", 260], ["tilt", 500]], settle);
      } else if (pick === 2) {
        img.animate([{ transform: "scale(1)" }, { transform: "scale(1.1, 1.06)", offset: 0.3 }, { transform: "scale(1.1, 1.06)", offset: 0.7 }, { transform: "scale(1)" }], { duration: 1500, easing: "ease-in-out" });
        const nibble: [OwlPose, number][] = [];
        for (let n = 0; n < 6; n++) nibble.push([n % 2 ? "preen2" : "preen1", 170]);
        play([...nibble, ["perch", 200], ["blink", 140]], settle);
      } else {
        // Off to another branch on screen if there is one, or a loop out and back to this one.
        const top = scrollY - tree.top, h = innerHeight;
        const near = perches.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== current && p.y > top + h * 0.15 && p.y < top + h * 0.85);
        flyTo(near.length ? near[Math.floor(Math.random() * near.length)].i : current);
      }
    };
    hit.addEventListener("click", onClick);
    return () => { cancelAnimationFrame(raf); clearInterval(flap); clearTimeout(idle); removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); hit.removeEventListener("click", onClick); };
  }, [tree, frames]);

  if (!tree) return null;
  return (
    <div className="owl-tree" ref={treeRef} style={{ top: tree.top, height: tree.height, width: Math.round(W * tree.size.k) }} aria-hidden="true">
      {tree.layers.flatMap((parts, i) =>
        parts.map((text, b) => {
          const { font, line } = tree.size, y = b * BAND * line, band = parts.length > 1;
          return (
            <pre
              key={`${TINTS[i]}-${b}`}
              className={band ? "ascii band" : "ascii"}
              data-y={y}
              data-i={b}
              style={{ color: TINTS[i], font: `${font}px/${line}px ${MONO}`, ...(band ? { top: y, bottom: "auto", height: BAND * line } : null) }}
            >
              {text}
            </pre>
          );
        }),
      )}
      {frames && (
        <div className="owl" ref={owlRef} style={{ width: OWL_BOX.w * tree.size.owl, height: OWL_BOX.h * tree.size.owl }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={imgRef} src={frames.perch} width={OWL_BOX.w * tree.size.owl} height={OWL_BOX.h * tree.size.owl} alt="" />
          {/* Only the owl's body takes clicks, not the empty space round it. */}
          <button
            ref={hitRef}
            className="owl-hit"
            tabIndex={-1}
            aria-label="Owl"
            style={{ left: OWL_HIT.x * tree.size.owl, top: OWL_HIT.y * tree.size.owl, width: OWL_HIT.w * tree.size.owl, height: OWL_HIT.h * tree.size.owl }}
          />
        </div>
      )}
    </div>
  );
}

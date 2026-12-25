import { needleBox } from "@/lib/needles";
import { pen, sheet, type Pen, type Sheet } from "@/lib/sheet";
import { BAND, W, type Size } from "@/lib/treeSizes";
import type { Perch } from "@/lib/owlRunner";

/**
 * Paints the pine tree beside the page. This takes over a second on a phone, so it normally runs in a
 * worker (lib/treeWorker.ts), next to the page and not in its way.
 */

/** One canvas of the finished tree, and where it goes, in CSS pixels. */
export type Piece = { name: "wood" | "band" | "limb"; sheet: Sheet; left: number; top: number; width: number; height: number };

const TX = W - 40; // centre of the trunk
const TIP = 30; // room above the crown for the pointed tip
const CROWN = 240; // height of the crown at the top
const GAP = 235; // usual space between the branches the owl uses
const PERCH_T = 0.5; // how far out along a branch the owl sits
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
 * greens. The wood goes on a canvas; the needles, which sway, are only collected, in three shades
 * from dark to light. Returns where the owl can perch, and the branches it sits on.
 */
async function paintTree(wood: Pen, needles: ReturnType<typeof needleBox>, full: number, breathe: () => Promise<void>) {
  const r = rng(1729), height = full - TIP;
  wood.translate(0, TIP);
  const needle = (shade: number, x: number, y: number, toX: number, toY: number) => needles.add(shade, x, y + TIP, toX, toY + TIP);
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
        needle(up ? 2 : n === 1 ? 1 : 0, px, py, px + Math.cos(na) * nl, py + Math.sin(na) * nl);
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

  // The tip: one thin shoot, with needles that get shorter towards its end.
  const q = rng(41);
  needle(0, TX, 4, TX, 4 - TIP);
  for (let y = 4; y > 3 - TIP; y -= 1.1) {
    for (const side of [-1, 1]) {
      const a = -Math.PI / 2 + side * (0.75 + q() * 0.5), l = 1.2 + (y + TIP) * 0.27 * (0.7 + 0.6 * q());
      needle(1, TX, y, TX + Math.cos(a) * l, y + Math.sin(a) * l);
    }
  }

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
    await breathe();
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
    perches.push({ x: x0 + Math.cos(ang) * len * PERCH_T, y: y1 - thick * 0.42 + TIP, ledge: { thick, slope: Math.tan(Math.PI - ang) + sag * PERCH_T } });
  }
  return { perches, limbs: limbs.map((l) => l.map((p) => ({ x: p.x, y: p.y + TIP }))) };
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
  const k = size.k * dpr * 1.5, c = sheet(Math.ceil(w * k), Math.ceil(h * k)), ctx = pen(c);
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
  return { name: "limb", sheet: c, left: left * size.k, top: top * size.k, width: w * size.k, height: h * size.k } satisfies Piece;
}

/** Cuts one layer of the tree into strips, so each strip of needles can sway on its own. `show` gives
    the canvas that has the layer from some height on, and the row of that canvas where it starts. */
function* strips(name: "wood" | "band", cssWidth: number, cssHeight: number, dpr: number, show: (from: number) => [canvas: Sheet, row: number]): Generator<Piece> {
  const w = Math.round(cssWidth * dpr), more = EDGE(dpr);
  for (let y = 0; y < cssHeight; y += BAND) {
    const hCss = Math.min(BAND, cssHeight - y), h = Math.round(hCss * dpr);
    const c = sheet(w, h), ctx = pen(c), [src, row] = show(Math.round(y * dpr) - more);
    // Drawn with a slight blur, so the needles read as soft clumps rather than sharp bristles. The
    // slice is a little taller than the strip, so the blur has real neighbours at its edges.
    if ("filter" in ctx) ctx.filter = `blur(${(0.9 * dpr).toFixed(1)}px)`;
    ctx.drawImage(src, 0, row, w, h + 2 * more, 0, -more, w, h + 2 * more);
    ctx.filter = "none";
    // The longest needles end softly instead of being cut off at the edge of the canvas; in front of
    // something bright that cut was a straight line.
    const soft = ctx.createLinearGradient(0, 0, w * 0.13, 0);
    soft.addColorStop(0, "transparent"); soft.addColorStop(1, "#000");
    ctx.globalCompositeOperation = "destination-in"; ctx.fillStyle = soft; ctx.fillRect(0, 0, w, h);
    yield { name, sheet: c, left: 0, top: y, width: cssWidth, height: hCss };
  }
}
const EDGE = (dpr: number) => Math.round(6 * dpr);

/** The whole tree, `height` CSS pixels tall, sharp for `dpr` dots per pixel. Gives nothing when it is no
    longer wanted. `breathe` is called in between, to let the page draw. */
export async function growTree(size: Size, height: number, dpr: number, gone: () => boolean, breathe: () => Promise<void>) {
  // Painted at full size, scaled down to fit the strip.
  const width = Math.round(W * size.k), scale = size.k * dpr, needles = needleBox();
  const wood = sheet(Math.round(width * dpr), Math.round(height * dpr)), ctx = pen(wood);
  ctx.scale(scale, scale);
  const { perches: spots, limbs } = await paintTree(ctx, needles, height / size.k, breathe);
  if (gone()) return null;
  const brush = needles.brush(wood.width, Math.round(BAND * dpr) + 2 * EDGE(dpr), scale), pieces: Piece[] = [];
  const all = function* () {
    yield* strips("wood", width, height, dpr, (from) => [wood, from]);
    yield* strips("band", width, height, dpr, (from) => [brush(from), 0]);
    for (const l of limbs) yield paintLimb(l, size, dpr);
  };
  for (const piece of all()) { pieces.push(piece); await breathe(); if (gone()) return null; }
  const perches: Perch[] = spots.map((p) => ({ x: p.x * size.k, y: p.y * size.k, ledge: p.ledge && { thick: p.ledge.thick * size.k, slope: p.ledge.slope } }));
  return { pieces, perches };
}

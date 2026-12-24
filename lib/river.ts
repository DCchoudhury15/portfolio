import { EYE, MAX_RINGS, openGorge, PHOTO, type GorgeView, type LoadedGorge } from "@/lib/gorge";

/**
 * The end of the home page: the Narmada between the Marble Rocks near Jabalpur at night, in the light
 * of the Moon. This file knows where the rocks stand in the window while you scroll, finds a free place
 * for the Moon between them, and makes the rings on the water. lib/gorge.ts draws it.
 *
 * All places here are in CSS pixels from the top left of the window.
 */

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const RISE = 0.62; // how fast the rocks rise, compared with the page

/** Draws the sky into a picture. top: which row of the window its first row is; rows: only between these heights. */
export type PaintSky = (o: { size: [number, number]; dpr: number; top: number; rows?: [number, number] }) => void;
/** Where the river is at this moment. */
export type RiverNow = {
  horizon: number;
  /** Where the Moon should hang, and how far the sky has turned towards that place, 0 to 1. */
  moon: { x: number; y: number }; pull: number;
};

/** calm: nothing moves by itself. ready: called when the rocks have arrived. failed: called when they cannot be drawn. */
export function openRiver(gl: WebGL2RenderingContext, calm: boolean, ready: () => void, failed: () => void) {
  const last = document.querySelector<HTMLElement>(".river-end");
  if (!last) return null;
  const gorge = openGorge(gl);

  let w = 1, h = 1, dpr = 1, gone = false, asked = false, land: LoadedGorge | null = null, seen = false;
  // Where everything is at this moment. wide: the photo's width in the window; near: how near the end of the page is, 0 to 1.
  let horizon = 0, midX = 0, focal = 1, wide = 1, lit = 0, wet = 0, shown = 0, near = 0, skyAt = -1e9, lastHorizon = NaN;
  let hangs: [number, number] | null = null, hangTo: [number, number] = [0.449, 0.45], hangAt = -1e9;
  const point: [number, number] = [0.62, 0.6], cam: [number, number, number] = [0, EYE, 0];
  const rings = new Float32Array(MAX_RINGS * 4), born = new Float64Array(MAX_RINGS).fill(-1e9);
  let nextRing = 0, lastRing = 0, ringX = 0, ringY = 0;

  /** The files are fetched when you come near the end of the page. */
  const load = () => {
    if (asked) return;
    asked = true;
    gorge.load(Math.max(w, h * 1.35) * dpr < 1300).then((g) => { if (!gone) { land = g; ready(); } }).catch((e) => {
      if (gone || gl.isContextLost()) return;
      console.warn("The rocks could not be loaded. " + e);
      gone = true; failed();
    });
  };

  const resize = (width: number, height: number, ratio: number) => { w = width; h = height; dpr = ratio; skyAt = hangAt = -1e9; hangs = null; };

  /** Where the Moon hangs when the page ends: low in the gap between the rocks, but not behind the words
      and pictures that stand in front of it. Tried from the water upwards; in widths of the photo. */
  const hang = (rest: number): [number, number] => {
    const foot = last.getBoundingClientRect().bottom - h, main = last.parentElement!, R = 26;
    const things = [...main.querySelectorAll(".contact :is(h2, p, .side, .mails > *, a), .listening :is(h2, p, .side, .t, img, .btn), .sky-note, .sky-note ~ .wrap > *")].flatMap((e) => {
      if (!e.matches("h2, p, .side, .t")) return [e.getBoundingClientRect()];
      const words = document.createRange(); words.selectNodeContents(e); // a line of text is often shorter than its box
      return [...words.getClientRects()];
    }).filter((r) => r.width && r.bottom - foot > 0);
    let best: [number, number] = [0.449, 0.45], room = -1;
    for (let v = 0.455; v > 0.20; v -= 0.004) {
      const u = mix(0.449, 0.472, ramp(0.42, 0.33, v)), x = midX + (u - 0.5) * wide, y = rest - (PHOTO.horizon - v) * wide;
      if (y < 100) break;
      const free = Math.min(...things.map((r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - foot - y, 0, y - r.bottom + foot))));
      if (free > room) { room = free; best = [u, v]; }
      if (free > R) break;
    }
    return best;
  };

  /** What the pointer touches: rock, water, or nothing (the sky). */
  const touchAt = (px: number, py: number) => {
    const dx = (px - midX) / focal, dy = (horizon - py) / focal, water = dy < 0 ? cam[1] / -dy : Infinity;
    if (land) for (let t = 3; t < Math.min(water, 300); t *= 1.05) {
      const X = cam[0] + dx * t, Y = cam[1] + dy * t, Z = cam[2] + t;
      const far = land.distance(0.5 + (PHOTO.focal * X) / Z, PHOTO.horizon - (PHOTO.focal * (Y - EYE)) / Z);
      if (far !== null && Z >= far * 0.985) return { rock: true, x: X, z: Z };
    }
    return water < 200 ? { rock: false, x: cam[0] + dx * water, z: cam[2] + water } : null;
  };
  /** Where a place in the photo is in the window now, and how many pixels a metre is there. */
  const project = (u: number, v: number, far: number) => {
    const X = ((u - 0.5) * far) / PHOTO.focal, Y = EYE - ((v - PHOTO.horizon) * far) / PHOTO.focal, k = focal / Math.max(1, far - cam[2]);
    return { x: midX + (X - cam[0]) * k, y: horizon - (Y - cam[1]) * k, metre: k };
  };

  const ring = (x: number, z: number, strength: number, ms: number) => {
    rings.set([x, z, 0, strength], nextRing * 4); born[nextRing] = ms; nextRing = (nextRing + 1) % MAX_RINGS;
  };
  /** A finger or a click on the water. */
  const touchWater = (px: number, py: number, ms: number) => {
    const p = seen && py > horizon ? touchAt(px, py) : null;
    if (!p || p.rock) return false;
    ring(p.x, p.z, 0.16, ms);
    return true;
  };

  /** Works out this moment. Returns null when the river is not on screen. */
  const step = (ms: number, dt: number, pointer: { x: number; y: number; on: boolean }, drift: number): RiverNow | null => {
    seen = false;
    if (gone) return null;
    // The rocks rise from below, dark behind the text, and stand in the light when the page ends.
    const t = ms / 1000, left = Math.max(0, last.getBoundingClientRect().bottom - h), rest = h * 0.80;
    if (left < h * 3.5) load();
    const zoom = Math.max(1.05, (rest * 0.74) / (PHOTO.horizon * w)), half = 0.5 / zoom, centre = clamp(w < h * 1.2 ? 0.44 : 0.5, half + 0.004, 0.992 - half);
    wide = w * zoom; focal = PHOTO.focal * wide; midX = w / 2 - (centre - 0.5) * wide;
    horizon = rest + left * RISE;
    if (horizon - PHOTO.horizon * wide > h || !gorge.open()) return null;
    seen = true;
    lit = mix(0.10, 1, ramp(h * 0.42, h * 0.02, left)); near = ramp(h * 1.5, h * 0.1, left);
    cam[0] = calm ? 0 : drift * 0.4 + Math.sin(t * 0.23) * 0.12;
    cam[1] = EYE + (calm ? 0 : Math.sin(t * 0.61) * 0.03 + Math.sin(t * 0.37 + 1) * 0.03);
    cam[2] = 5 * ramp(h * 1.1, 0, left);
    const want = land ? 1 : 0;
    wet = calm ? 1 : wet + (1.001 - wet) * (1 - Math.pow(0.95, dt));
    shown = calm ? want : shown + (want - shown) * (1 - Math.pow(0.965, dt));
    if (!calm) {
      // The light follows the pointer. Nobody pointing: it wanders over the walls by itself.
      const px = pointer.on ? pointer.x / w : 0.5 + 0.42 * Math.sin(t * 0.22), py = pointer.on ? 1 - pointer.y / h : 0.55 + 0.2 * Math.sin(t * 0.17), go = 1 - Math.pow(0.93, dt);
      point[0] += (px - point[0]) * go; point[1] += (py - point[1]) * go;
      // Moving over the water leaves small rings.
      if (pointer.on && pointer.y > horizon && ms - lastRing > 260 && Math.hypot(pointer.x - ringX, pointer.y - ringY) > 14) {
        const p = touchAt(pointer.x, pointer.y);
        if (p && !p.rock) { ring(p.x, p.z, 0.05, ms); lastRing = ms; ringX = pointer.x; ringY = pointer.y; }
      }
    }
    for (let i = 0; i < MAX_RINGS; i++) { const age = (ms - born[i]) / 1000; rings[i * 4 + 2] = age; if (age > 8) rings[i * 4 + 3] = 0; }
    // Looked up again every second: the names above it come later, and a font can change where a line breaks.
    if (left < h * 1.6 && (calm || ms - hangAt > 1000)) { hangTo = hang(rest); hangAt = ms; if (calm) hangs = hangTo; }
    if (hangAt > 0 || calm) { hangs ??= [...hangTo]; const go = 1 - Math.pow(0.94, dt); hangs[0] += (hangTo[0] - hangs[0]) * go; hangs[1] += (hangTo[1] - hangs[1]) * go; }
    const [u, v] = hangs ?? hangTo;
    return { horizon, pull: near, moon: { x: midX + (u - 0.5) * wide, y: horizon - (PHOTO.horizon - v) * wide } };
  };

  /** Draws the sky, the water and the rocks. moon: where the Moon really is in this sky, and how much of it shows. */
  const draw = (ms: number, sky: PaintSky, moon: { x: number; y: number; on: number }) => {
    if (!seen) return;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, H0 = H - horizon * dpr;
    const v: GorgeView = {
      W, H, focal: focal * dpr, midX: midX * dpr, horizon: H0, cam, time: calm ? 0 : ms / 1000,
      moon: { x: moon.x * dpr, y: H - moon.y * dpr, on: moon.on * ramp(0, 0.5, lit) }, rings, show: shown, wet: Math.min(1, wet), near, point, dpr,
    };
    const deep = Math.ceil(clamp(h - horizon, 8, h) + 30) * dpr, water = horizon < h;
    if (water) {
      if (ms - skyAt > 100 || Math.abs(horizon - lastHorizon) > 0.5) {
        gorge.sky(W, deep, (pw, ph, scale) => sky({ size: [pw, ph], dpr: dpr * scale, top: horizon - deep / dpr }));
        skyAt = ms; lastHorizon = horizon;
      }
      gorge.mirror(land, v, deep);
    }
    sky({ size: [W, H], dpr, top: 0, rows: [v.wet < 1 ? 0 : Math.max(0, H0 - 2), H] }); // while the water comes, it comes out of the sky
    gorge.draw(land, v, deep, water);
  };

  return {
    resize, step, draw, touchWater, project,
    /** Is there rock or water in front of the sky here? */
    covers: (x: number, y: number) => seen && (y > horizon || !!touchAt(x, y)?.rock),
    /** How much of the rock shows, 0 to 1. */
    shown: () => (seen ? shown : 0),
    stop: () => { gone = true; },
  };
}

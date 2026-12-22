// Builds public/owl.bin, the 3D owl that lives on the page. Run it again after changing the shape:
//
//   node scripts/build-owl.mjs
//
// The owl is a simple body covered with about 4,300 single feathers. For every feather the file holds
// where it grows, how it lies, its size and its markings, plus how much sky light reaches it (worked
// out here once, because it is slow). lib/owl3d.ts draws it and moves it.
//
// Space: the feet stand at y = 0, the top of the head is near y = 1, the owl looks along +z.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const { sin, cos, abs, min, max, sqrt, hypot, PI, pow, round, floor } = Math;

/* ---------- small helpers ---------- */
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261222);
const around = (x, k) => x * (1 + (R() * 2 - 1) * k);
// A smooth curve through points, t from 0 to 1 over the given stops.
function curve(stops) {
  return (t) => {
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
    const [t0, p1] = stops[i], [t1, p2] = stops[i + 1];
    const p0 = (stops[i - 1] || stops[i])[1], p3 = (stops[i + 2] || stops[i + 1])[1];
    const u = clamp((t - t0) / (t1 - t0));
    const one = (a, b, c, d) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
    return Array.isArray(p1) ? p1.map((_, k) => one(p0[k], p1[k], p2[k], p3[k])) : one(p0, p1, p2, p3);
  };
}

/* ---------- distance formulas ---------- */
const egg = (p, c, r) => {
  const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2];
  const a = hypot(x / r[0], y / r[1], z / r[2]), b = hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
  return b < 1e-9 ? -min(...r) : (a * (a - 1)) / b;
};
const limb = (p, a, b, ra, rb) => {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = p[0] - a[0], v = p[1] - a[1], w = p[2] - a[2];
  const h = clamp((u * x + v * y + w * z) / (x * x + y * y + z * z));
  return hypot(u - x * h, v - y * h, w - z * h) - mix(ra, rb, h);
};
const join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const both = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; };
const cut = (a, b, k) => both(a, -b, k);

/* ---------- the shape under the feathers ---------- */
const EYE = [0.083, 0.842, 0.116], EYE_R = 0.0505, EYE_AXIS = norm([0.13, -0.02, 1]);

function headF(q) {
  const p = [abs(q[0]), q[1], q[2]];
  let d = egg(p, [0, 0.852, 0.0], [0.206, 0.160, 0.186]);
  d = join(d, egg(p, [0.045, 0.782, 0.014], [0.168, 0.118, 0.166]), 0.07); // cheeks
  d = both(d, p[1] - 0.984, 0.07); // a flat crown between the ears
  d = cut(d, egg(p, [0.094, 0.836, 0.232], [0.094, 0.092, 0.082]), 0.045); // the bowl round each eye
  d = join(d, limb(p, [0.004, 0.846, 0.172], [0.122, 0.950, 0.092], 0.016, 0.012), 0.034); // brow, rising to the ears
  d = join(d, limb(p, [0, 0.860, 0.160], [0, 0.785, 0.176], 0.018, 0.028), 0.03); // between the eyes, down to the beak
  return d;
}
function bodyF(q) {
  const p = [abs(q[0]), q[1], q[2]];
  let d = egg(p, [0, 0.500, 0.034], [0.222, 0.272, 0.208]);
  d = join(d, egg(p, [0, 0.620, -0.010], [0.224, 0.158, 0.184]), 0.1);
  d = join(d, egg(p, [0, 0.715, 0.0], [0.204, 0.140, 0.176]), 0.1);
  d = join(d, egg(p, [0, 0.300, 0.030], [0.200, 0.215, 0.180]), 0.1);
  d = join(d, egg(p, [0, 0.195, -0.085], [0.130, 0.150, 0.112]), 0.1);
  d = join(d, limb(p, [0.092, 0.200, 0.062], [0.086, 0.046, 0.086], 0.084, 0.046), 0.05);
  return d;
}
const skinF = (p) => join(headF(p), bodyF(p), 0.06);
const grad = (f, p, e = 0.003) => norm([
  f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
  f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
  f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
]);
const settle = (f, p, n = 5) => { for (let i = 0; i < n; i++) p = add(p, grad(f, p), -f(p) * 0.95); return p; };
// How much a spot turns with the head: 0 on the body, 1 on the head, soft in the neck.
const headWeight = (p) => ramp(0.47, 0.80, p[1] + p[2] * 0.10);

/* ---------- a mesh from a distance formula (surface nets) ---------- */
function solid(f, lo, hi, cell) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n;
  const at = (i, j, k) => i + nx * (j + ny * k), v = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f([lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell]);
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let q = 0; q < 8; q++) if (v[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))] < 0) m |= 1 << q;
    if (m === 0 || m === 255) continue;
    id[at(i, j, k)] = pos.length;
    pos.push(settle(f, [lo[0] + (i + 0.5) * cell, lo[1] + (j + 0.5) * cell, lo[2] + (k + 0.5) * cell], 4));
  }
  const quad = (a, b, c, d, flip) => { if (min(a, b, c, d) < 0) return; if (flip) tri.push([a, c, b], [a, d, c]); else tri.push([a, b, c], [a, c, d]); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = v[at(i, j, k)] < 0;
    if (a !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
    if (a !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a);
    if (a !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
  }
  return { pos, tri };
}

/* ---------- feathers ---------- */
// Kinds: how a feather is marked. lib/owl3d.ts paints them.
const PLAIN = 0, STREAK = 1, BARS = 2, FLIGHT = 3, HAIR = 4, EAR = 5, RIM = 6;

// A turn (as a quaternion) that puts a feather's length along `along` and its face towards `out`.
function lie(along, out) {
  const y = norm(along), z = norm(add(out, y, -dot(out, y))), x = cross(y, z);
  const m = [x, y, z], t = x[0] + y[1] + z[2];
  let q;
  if (t > 0) { const s = sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  void m;
  return q;
}
const spin = (q, v) => { const u = [q[0], q[1], q[2]], c = add(cross(u, v), v, q[3]); return add(v, cross(u, c), 2); };

const body = []; // feathers on the body and head: these only follow the body and the head
const wing = []; // one wing, the other is its mirror image: moved by lib/owl3d.ts
const feather = (list, o) => { list.push({ lift: 0.2, curl: -0.3, cup: 0.25, kind: PLAIN, mark: 0, dark: 0, head: 0, seed: floor(R() * 256), ...o }); return list[list.length - 1]; };

/* ----- the coat: evenly scattered over the skin, lying along the way feathers grow ----- */
const skin = solid(skinF, [-0.3, 0.0, -0.3], [0.3, 1.06, 0.32], 0.02);
{
  const eyeSide = (p) => [EYE[0] * (p[0] < 0 ? -1 : 1), EYE[1], EYE[2]];
  // Distance from the middle of the nearer face disc, seen from the front.
  const disc = (p) => { const e = eyeSide(p); return hypot(p[0] - e[0] * 1.04, (p[1] - e[1] + 0.004) * 0.98); };
  const spacing = (p) => {
    const y = p[1];
    if (y > 0.76) return 0.0145;
    if (y > 0.60) return mix(0.0205, 0.0145, ramp(0.60, 0.78, y));
    if (y > 0.20) return 0.0205;
    return mix(0.0120, 0.0205, ramp(0.05, 0.22, y));
  };
  // Many random spots on the skin, kept only where there is room.
  const areas = [], total = skin.tri.reduce((s, t) => { const [a, b, c] = t.map((i) => skin.pos[i]); s += hypot(...cross(add(b, a, -1), add(c, a, -1))) / 2; areas.push(s); return s; }, 0);
  const cell = 0.026, grid = new Map(), key = (a, b, c) => a + 100 * b + 10000 * c;
  const kept = [];
  for (let i = 0; i < 90000; i++) {
    const x = R() * total;
    let lo = 0, hi = areas.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (areas[m] < x) lo = m + 1; else hi = m; }
    const [a, b, c] = skin.tri[lo].map((k) => skin.pos[k]);
    let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    let p = add(add(a, add(b, a, -1), u), add(c, a, -1), v);
    if (p[1] < 0.028) continue;
    const r = spacing(p), g = [floor((p[0] + 0.5) / cell), floor((p[1] + 0.2) / cell), floor((p[2] + 0.5) / cell)];
    let ok = true;
    for (let dx = -1; dx <= 1 && ok; dx++) for (let dy = -1; dy <= 1 && ok; dy++) for (let dz = -1; dz <= 1 && ok; dz++) {
      const near = grid.get(key(g[0] + dx, g[1] + dy, g[2] + dz));
      if (near) for (const o of near) if ((o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2 + (o[2] - p[2]) ** 2 < r * r) { ok = false; break; }
    }
    if (!ok) continue;
    const k = key(...g);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p); kept.push(p);
  }
  for (let p of kept) {
    p = settle(skinF, p, 3);
    const n = grad(skinF, p), [x, y, z] = p, side = x < 0 ? -1 : 1, r = spacing(p);
    if (z > 0.09 && disc(p) < 0.090 && y < 0.925) continue; // the face is made by hand below
    if (hypot(x * 1.2, y - 0.79, z - 0.21) < 0.034) continue; // room for the beak
    // On the head feathers lie away from the beak; on the body they lie down and a little outwards.
    const onHead = ramp(0.70, 0.80, y) * ramp(-0.12, 0.05, z);
    const away = norm([x, y - 0.80, z - 0.20]), down = [x * 0.42, -1, z < 0 ? -0.12 : -0.02];
    let along = add(mul(away, onHead * 1.6), down, 1 - onHead * 0.85);
    along = norm(add(along, n, -dot(along, n)));
    const jitter = (R() - 0.5) * 0.36; // no two feathers lie quite the same way
    along = norm(add(mul(along, cos(jitter)), cross(n, along), sin(jitter)));
    const leg = y < 0.13 && z > -0.02, front = ramp(-0.02, 0.08, z), bib = ramp(0.60, 0.66, y) * ramp(0.80, 0.74, y) * front;
    let kind = PLAIN, mark = 0, L = r * 3.3, W = r * 0.90, lift = 0.24, curl = -0.40;
    const roll = R();
    if (leg) { L = r * 3; W = r * 0.72; lift = 0.2; curl = -0.2; }
    else if (y > 0.78) { L = r * 2.5; W = r * 0.72; lift = 0.17; curl = -0.2; if (roll < 0.20 && !(z > 0.10 && y < 0.958)) { kind = STREAK; mark = 0.55 + R() * 0.4; } }
    else if (bib > 0.5) { L = r * 3.7; lift = 0.34; curl = -0.52; } // the pure white throat
    else if (z > 0) {
      const upper = ramp(0.40, 0.56, y);
      if (roll < mix(0.22, 0.10, upper) * (1 - 0.6 * ramp(0.10, 0.0, abs(x)))) { kind = R() < upper * 0.9 ? STREAK : BARS; mark = mix(0.75, 1.0, R()); }
    } else { if (roll < 0.42) { kind = BARS; mark = 0.75 + R() * 0.25; } }
    feather(body, { p, q: lie(along, n), L: around(L, 0.16), W: around(W, 0.12), lift: around(lift, 0.35), curl, kind, mark, head: headWeight(p), side });
  }
}

/* ----- the face: rings of fine hair feathers round each eye, a dark rim, white brows ----- */
for (const side of [-1, 1]) {
  const cx = EYE[0] * 1.04 * side, cy = EYE[1] - 0.004;
  const land = (x, y) => { let z = 0.34; for (let i = 0; i < 40; i++) { const d = skinF([x, y, z]); if (d < 4e-4) break; z -= d * 0.8; } return [x, y, z]; };
  const rings = 9;
  for (let k = 0; k < rings; k++) {
    const rad = mix(0.0435, 0.104, k / (rings - 1)), count = round(rad * 640);
    for (let i = 0; i < count; i++) {
      const a = ((i + (k % 2) / 2) / count) * PI * 2 + (R() - 0.5) * 0.05, ox = cos(a) * side, oy = sin(a); // a = 0 points away from the beak
      const x = cx + ox * rad, y = cy + oy * rad;
      if (x * side < 0.012 || (oy > 0.55 && k > 3)) continue;
      const p = land(x, y), n = grad(skinF, p);
      if (hypot(p[0] * 1.3, p[1] - 0.79, p[2] - 0.21) < 0.026) continue;
      let along = [ox, oy - 0.18, -0.05]; along = norm(add(along, n, -dot(along, n)));
      const outer = ramp(0.15, 0.8, cos(a)), edge = k >= rings - 2 && cos(a) > -0.35 && oy < 0.62;
      // Darker close to the eye and towards the outer side, pale in between.
      const dark = edge ? 0.92 : clamp(0.50 * ramp(0.060, 0.044, rad) + 0.34 * outer * ramp(0.076, 0.098, rad) + 0.08 * R());
      feather(body, { p: add(p, n, 0.002), q: lie(along, n), L: edge ? around(0.036, 0.2) : around(0.044, 0.2), W: edge ? 0.0105 : 0.0082, lift: edge ? 0.34 : 0.14, curl: edge ? -0.4 : 0.05, cup: 0.1, kind: edge ? RIM : HAIR, dark, mark: edge ? 1 : 0, head: 1, side });
    }
  }
  // The white V over the eyes: it hangs over the top of each eye and gives the owl its stare.
  for (let row = 0; row < 4; row++) for (let i = 0; i < 24; i++) {
    const t = (i + R() * 0.6) / 23, b = mix3([0.008 * side, 0.856, 0.190], [0.114 * side, 0.946, 0.116], t), up = (row - 1.2) * 0.0072 * (1 - 0.6 * t);
    let p = [b[0] - up * 0.5 * side, b[1] + up, b[2]];
    p = settle(skinF, p, 5);
    const n = grad(skinF, p);
    let along = [mix(0.86, 0.50, t) * side, mix(0.36, 0.96, t) - row * 0.04, -0.30]; along = norm(add(along, n, -dot(along, n)));
    feather(body, { p: add(p, n, 0.003 + (3 - row) * 0.0012), q: lie(along, n), L: around(mix(0.050, 0.036, t), 0.15), W: mix(0.0092, 0.0070, t), lift: 0.20, curl: -0.25, cup: 0.2, dark: row === 3 ? 0.25 * R() : 0.03 * R(), head: 1, side });
  }
  // The heavy edge of the brow, reaching out over the eye.
  for (let i = 0; i < 30; i++) {
    const t = i / 29, b = mix3([0.018 * side, 0.849, 0.186], [0.128 * side, 0.930, 0.120], t);
    const p = settle(skinF, b, 5), n = grad(skinF, p);
    let along = [mix(0.74, 0.60, t) * side, mix(0.14, 0.50, t), 0.05]; along = norm(add(along, n, -dot(along, n) * 0.7));
    feather(body, { p: add(p, n, 0.003), q: lie(along, norm(add(n, [0, 0.5, 0.3]))), L: around(0.040, 0.18), W: 0.0088, lift: 0.22, curl: -0.55, cup: 0.15, dark: 0.05 + 0.35 * ramp(0.7, 1, t), head: 1, side });
  }
  // Ear tufts: long pointed feathers with dark middles, from the end of the brow.
  for (let i = 0; i < 15; i++) {
    const t = i / 14, behind = i % 2, L = 0.180 * (1 - 1.5 * (t - 0.42) ** 2) * (behind ? 0.94 : 1), out = mix(0.52, 0.20, t);
    feather(body, { p: [mix(0.084, 0.150, t) * side, mix(0.962, 0.918, t), mix(0.090, 0.058, t) - behind * 0.012], q: lie([sin(out) * side, cos(out), -0.14], [0.25 * side, 0.16, 1]), L: around(L, 0.04), W: 0.0132, lift: 0.02, curl: -0.16, cup: 0.35, kind: EAR, mark: behind ? 0.8 : 0.55, dark: behind ? 0.05 : 0.16 * ramp(0.7, 1, t), head: 1, side });
  }
  // Bristles over the root of the beak, sweeping down and out.
  for (let i = 0; i < 46; i++) {
    const t = i / 45, x = mix(0.006, 0.030, R()), y = mix(0.862, 0.792, t);
    const p = settle(skinF, [x * side, y, 0.2], 5), n = grad(skinF, p);
    feather(body, { p: add(p, n, 0.002), q: lie([mix(0.25, 0.8, t) * side, -1, 0.12], n), L: around(0.050, 0.2), W: 0.0088, lift: 0.36, curl: -0.42, cup: 0.1, kind: HAIR, dark: 0.06 * R(), head: 1, side });
  }
}

/* ----- a folded wing: a curved sheet that hugs the body; s runs from shoulder to wing tip, q from the front edge to the back ----- */
const hug = (p, off) => { const q = settle(skinF, p, 6); return add(q, grad(skinF, q), off); };
const front = curve([[0, hug([0.150, 0.706, 0.080], 0.004)], [0.15, hug([0.206, 0.628, 0.112], 0.004)], [0.35, hug([0.225, 0.490, 0.104], 0.006)], [0.55, hug([0.215, 0.345, 0.072], 0.010)], [0.75, [0.182, 0.190, 0.004]], [0.9, [0.134, 0.050, -0.078]], [1, [0.112, -0.045, -0.150]]]);
const middle = curve([[0, [0.200, 0.712, -0.020]], [0.15, [0.282, 0.632, -0.002]], [0.35, [0.300, 0.490, -0.014]], [0.55, [0.276, 0.335, -0.042]], [0.75, [0.220, 0.175, -0.086]], [0.9, [0.158, 0.038, -0.134]], [1, [0.120, -0.045, -0.172]]]);
const back = curve([[0, [0.120, 0.720, -0.128]], [0.15, [0.166, 0.620, -0.170]], [0.35, [0.172, 0.470, -0.200]], [0.55, [0.150, 0.320, -0.212]], [0.75, [0.115, 0.170, -0.214]], [0.9, [0.092, 0.040, -0.214]], [1, [0.092, -0.042, -0.214]]]);
const sheet = (s, q) => { const a = front(s), b = back(s), m = middle(s), c = add(mul(m, 2), add(a, b), -0.5); return add(add(mul(a, (1 - q) * (1 - q)), c, 2 * q * (1 - q)), b, q * q); };
const sheetOut = (s, q) => { const e = 0.01, a = add(sheet(min(1, s + e), q), sheet(max(0, s - e), q), -1), b = add(sheet(s, min(1, q + e)), sheet(s, max(0, q - e)), -1), n = norm(cross(a, b)); return n[0] < 0 && abs(n[0]) > 0.2 ? mul(n, -1) : dot(n, add(sheet(s, 0.5), [0, 0, -0.05], -1)) < 0 && n[0] < 0 ? mul(n, -1) : n; };

// The open wing, flat: a is the distance out from the shoulder, c the distance ahead of it.
const EDGE = curve([[0, 0.050], [0.12, 0.056], [0.26, 0.098], [0.335, 0.108], [0.42, 0.088], [0.5, 0.050]]); // front edge
const BONE = curve([[0, -0.030], [0.13, -0.050], [0.335, 0.045], [0.5, 0.020]]); // where the long feathers grow
const deg = PI / 180;

// Puts one wing feather in both states: folded (from s0,q0 to s1,q1 on the sheet, `off` above it) and open (a, c, angle, height).
function wingFeather(s0, q0, s1, q1, off, open, o) {
  const a = sheet(s0, q0), b = sheet(s1, q1), m = sheet((s0 + s1) / 2, (q0 + q1) / 2), L0 = hypot(...add(b, a, -1));
  const n = sheetOut((s0 + s1) / 2, (q0 + q1) / 2), along = add(b, a, -1), z = norm(add(n, norm(along), -dot(n, norm(along))));
  const sag = dot(add(m, mul(add(a, b), 0.5), -1), z), curl = clamp((-8 * sag) / L0, -1.2, 1.2);
  return feather(wing, { p: add(a, n, off), q: lie(along, n), L: L0, foldLift: -curl / 2, foldCurl: curl, open, lift: 0.02, curl: -0.10, cup: 0.16, ...o });
}
// Secondaries: 0 is the innermost and lies on top.
for (let i = 0; i < 15; i++) {
  const f = i / 14;
  wingFeather(mix(0.20, 0.33, f), mix(0.80, 0.20, f), mix(0.52, 0.80, f), mix(0.90, 0.44, f), 0.0100 - 0.0006 * i,
    { a: mix(0.0, 0.325, f), c: BONE(mix(0, 0.325, f)), ang: mix(-12, 17, f) * deg, up: 0.004 - 0.0004 * i, L: mix(0.205, 0.300, ramp(0, 0.55, f)) },
    { W: 0.0345, kind: FLIGHT, mark: 0.86, bone: 1 });
}
// Primaries: 9 is the outermost.
const long = [0.312, 0.330, 0.350, 0.372, 0.394, 0.410, 0.416, 0.404, 0.372, 0.306];
for (let j = 0; j < 10; j++) {
  const g = j / 9, a = mix(0.337, 0.500, pow(g, 0.9));
  wingFeather(mix(0.35, 0.30, g), mix(0.18, 0.05, g), mix(0.82, 1.0, sin(g * PI * 0.62)), mix(0.45, 0.30, g), 0.0006 - 0.0006 * j,
    { a, c: BONE(a), ang: mix(23, 85, pow(g, 1.15)) * deg, up: -0.003 - 0.0005 * j, L: long[j] },
    { W: mix(0.0335, 0.0250, g), kind: FLIGHT, mark: 1, bone: 2 });
}
// Coverts: rows like roof tiles, from the long ones over the flight feathers to the tiny ones on the front edge.
const row = (n, s0, s1, off, rise, L, W, kind, mark, up, slant) => {
  for (let i = 0; i < n; i++) {
    const bare = R() < 0.42; // many are plain white
    const q = clamp((i + 0.5 + (R() - 0.5) * 0.25) / n), a = mix(0.505, 0.0, q), j = (R() - 0.5) * 0.014;
    const ang = a > 0.337 ? mix(23, 80, pow((a - 0.337) / 0.163, 1.15)) : mix(-10, 19, a / 0.337);
    wingFeather(max(0, s0 + j + slant * (q - 0.3)), q, s1 + j + slant * (q * 1.6 - 0.3) + (R() - 0.5) * 0.02, mix(q, 0.5, 0.12), off, { a, c: mix(BONE(a), EDGE(a), rise), ang: ang * deg, up: up * 0.0028 + 0.004, L: around(L, 0.06) },
      { W, kind: bare ? PLAIN : kind, mark: bare ? 0 : mark * (0.7 + 0.3 * R()), bone: a > 0.337 ? 2 : a > 0.13 ? 1 : 0, lift: 0.05, curl: -0.16, cup: 0.22 });
  }
};
row(17, 0.225, 0.415, 0.0120, 0.06, 0.140, 0.0270, BARS, 1.0, 1, 0.075);
row(17, 0.150, 0.300, 0.0140, 0.38, 0.112, 0.0255, BARS, 1.0, 2, 0.050);
row(18, 0.090, 0.205, 0.0160, 0.58, 0.086, 0.0235, BARS, 0.95, 3, 0.035);
row(18, 0.045, 0.140, 0.0178, 0.75, 0.068, 0.0215, BARS, 0.85, 4, 0.02);
row(18, 0.005, 0.095, 0.0194, 0.90, 0.054, 0.0200, STREAK, 0.7, 5, 0.01);
row(16, 0.000, 0.055, 0.0206, 1.00, 0.042, 0.0180, PLAIN, 0.1, 6, 0);
// The lining under the wing: white, with a faint shade at the wrist.
const lining = (n, rise, L, W, up) => {
  for (let i = 0; i < n; i++) {
    const q = clamp((i + 0.5) / n), a = mix(0.500, 0.0, q), ang = a > 0.337 ? mix(23, 80, pow((a - 0.337) / 0.163, 1.15)) : mix(-10, 19, a / 0.337);
    const patch = L < 0.12 && L > 0.07 ? ramp(0.075, 0.015, abs(a - 0.385)) : 0;
    wingFeather(0.16 + (1 - rise) * 0.1, q, 0.30 + (1 - rise) * 0.16, q, 0.006, { a, c: mix(BONE(a), EDGE(a), rise), ang: ang * deg, up: -0.008 - up * 0.0028, L: around(L, 0.06) },
      { W, kind: PLAIN, mark: 0, dark: patch * 0.16, bone: a > 0.337 ? 2 : a > 0.13 ? 1 : 0, lift: -0.05, curl: 0.12, cup: -0.2, under: 1 });
  }
};
lining(17, 0.05, 0.132, 0.0265, 1);
lining(17, 0.40, 0.104, 0.0250, 2);
lining(17, 0.68, 0.078, 0.0225, 3);
lining(16, 0.92, 0.052, 0.0195, 4);

// Feathers of the breast that lap over the front edge of the folded wing.
for (const side of [-1, 1]) for (let r = 0; r < 3; r++) for (let i = 0; i < 26; i++) {
  const s = mix(-0.01, 0.66, (i + R() * 0.7) / 26), e = front(max(0, s)), n0 = grad(skinF, e);
  let p = settle(skinF, add(e, norm(cross(n0, [0, 1, 0])), (0.010 + r * 0.018) * (cross(n0, [0, 1, 0])[2] > 0 ? 1 : -1)), 5);
  const n = grad(skinF, p); let along = [0.34, -1, -0.10]; along = norm(add(along, n, -dot(along, n)));
  const roll = R();
  p = [p[0] * side, p[1], p[2]];
  const flipX = (v) => [v[0] * side, v[1], v[2]];
  feather(body, { p: add(p, flipX(n), 0.004), q: lie(flipX(along), flipX(n)), L: around(0.072, 0.2), W: around(0.0185, 0.12), lift: around(0.34, 0.25), curl: -0.46, kind: roll < 0.16 ? BARS : PLAIN, mark: roll < 0.16 ? 0.85 : 0, head: headWeight(p), side });
}

// Shoulder feathers, from the neck over the top of the wing.
for (const side of [-1, 1]) for (let r = 0; r < 4; r++) for (let i = 0; i < 15; i++) {
  const q = clamp((i + R() * 0.8) / 15), a = mix3(front(0), back(0), q), p0 = settle(skinF, add(a, [-0.012 - r * 0.018, 0.052 - r * 0.026, 0]), 5), n0 = grad(skinF, p0);
  let along = [0.62, -0.80, mix(0.16, -0.20, q)]; along = norm(add(along, n0, -dot(along, n0) * 0.75));
  const m = (v) => [v[0] * side, v[1], v[2]], roll = R();
  feather(body, { p: add(m(p0), m(n0), 0.004), q: lie(m(along), m(n0)), L: around(0.084, 0.18), W: around(0.0190, 0.12), lift: around(0.22, 0.25), curl: -0.30, kind: roll < 0.22 ? BARS : PLAIN, mark: roll < 0.22 ? 0.85 : 0, head: headWeight(p0) * 0.6, side });
}

/* ---------- beak, toes and claws, eye rims ---------- */
const parts = { pos: [], nor: [], mat: [], head: [], tri: [] }; // mat: 0 skin, 1 horn, 2 toe, 3 eye rim, 4 left foot, 5 right foot is added to 1 and 2 below
function tube(way, size, steps, sides, mat, head, foot = 0) {
  const base = parts.pos.length;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = way(t), d = norm(add(way(min(1, t + 0.01)), way(max(0, t - 0.01)), -1)), x = norm(cross(d, [0, 0.0001, 1])), side = abs(x[0]) < 0.2 ? [1, 0, 0] : x, up = cross(side, d);
    const [w, h] = size(t);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * PI * 2;
      parts.pos.push(add(add(p, side, cos(a) * w), up, sin(a) * h));
      parts.nor.push(norm(add(mul(side, cos(a) / max(w, 1e-3)), up, sin(a) / max(h, 1e-3))));
      parts.mat.push(mat + foot * 8); parts.head.push(head);
      if (i < steps) { const q = base + i * sides + j, r = base + i * sides + ((j + 1) % sides); parts.tri.push([q, r, r + sides], [q, r + sides, q + sides]); }
    }
  }
}
// The beak: steep, hooked, half buried in bristles.
tube(curve([[0, [0, 0.832, 0.168]], [0.3, [0, 0.822, 0.208]], [0.55, [0, 0.798, 0.232]], [0.8, [0, 0.768, 0.236]], [1, [0, 0.727, 0.224]]]), (t) => [mix(0.0220, 0.0010, pow(t, 1.8)), mix(0.020, 0.0010, pow(t, 1.5))], 14, 12, 1, 1);
for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
  const x = side * (0.084 + (i - 1) * 0.033), foot = side < 0 ? 1 : 2, w = i === 1 ? 1.05 : 0.94, r = side * 0.086;
  const toe = curve([[0, [r, 0.060, 0.074]], [0.35, [mix(r, x, 0.75), 0.028, 0.112]], [0.7, [x, 0.003, 0.138]], [1, [x * 1.02, -0.020, 0.144]]]);
  tube(toe, (t) => { const k = w * mix(0.0190, 0.0135, t) * sqrt(max(0.02, 1 - pow(t, 7))); return [k, k * 0.95]; }, 10, 8, 2, 0, foot);
  tube(curve([[0, [x * 1.02, -0.010, 0.147]], [0.4, [x * 1.022, -0.032, 0.153]], [0.75, [x * 1.02, -0.052, 0.147]], [1, [x * 1.015, -0.067, 0.132]]]), (t) => [w * mix(0.0082, 0.0006, pow(t, 1.4)), w * mix(0.0098, 0.0006, pow(t, 1.4))], 9, 8, 1, 0, foot);
}

/* ---------- how much sky light reaches each spot (ambient occlusion) ---------- */
// The same bend as in lib/owl3d.ts: u across from -1 to 1, t from root to tip.
const ROWS = 4, TS = [0, 0.36, 0.70, 1], US = [-1, 0, 1];
function bend(f, u, t, folded) {
  const lift = folded ? f.foldLift ?? f.lift : f.lift, curl = folded ? f.foldCurl ?? f.curl : f.curl;
  const p = [u * f.W, f.L * t * (1 - (curl * curl * t * t) / 6), f.L * (lift * t + 0.5 * curl * t * t) - f.cup * f.W * u * u];
  const n = norm([2 * f.cup * u, -(lift + curl * t), 1]);
  return { p: add(f.p, spin(f.q, p)), n: spin(f.q, n) };
}
const all = [...body.map((f) => ({ f, m: 1 })), ...wing.map((f) => ({ f, m: 1, folded: true })), ...wing.map((f) => ({ f, m: -1, folded: true }))];
const tris = [], flip = (p, m) => [p[0] * m, p[1], p[2]];
for (const { f, m, folded } of all) for (let k = 0; k < ROWS - 1; k++) {
  const w = [0.8, 1, 0.95, 0.45], g = (u, i) => flip(bend(f, u * w[i], TS[i], folded).p, m), a = g(-1, k), b = g(1, k), c = g(1, k + 1), d = g(-1, k + 1);
  tris.push([a, b, c], [a, c, d]);
}
for (const t of skin.tri) tris.push(t.map((i) => add(skin.pos[i], grad(skinF, skin.pos[i]), -0.008)));
for (const t of parts.tri) tris.push(t.map((i) => parts.pos[i]));
// A grid of boxes that knows which triangles are near.
const LO = [-0.45, -0.25, -0.45], CELL = 0.022, NX = 41, NY = 64, NZ = 41, boxes = Array.from({ length: NX * NY * NZ }, () => []);
tris.forEach((t, i) => {
  const lo = [0, 1, 2].map((k) => floor((min(t[0][k], t[1][k], t[2][k]) - LO[k]) / CELL)), hi = [0, 1, 2].map((k) => floor((max(t[0][k], t[1][k], t[2][k]) - LO[k]) / CELL));
  for (let z = max(0, lo[2]); z <= min(NZ - 1, hi[2]); z++) for (let y = max(0, lo[1]); y <= min(NY - 1, hi[1]); y++) for (let x = max(0, lo[0]); x <= min(NX - 1, hi[0]); x++) boxes[x + NX * (y + NY * z)].push(i);
});
const E1 = tris.map((t) => add(t[1], t[0], -1)), E2 = tris.map((t) => add(t[2], t[0], -1));
function blocked(o, d, far) {
  const step = CELL * 0.5; let last = -1;
  for (let r = 0; r < far; r += step) {
    const x = floor((o[0] + d[0] * r - LO[0]) / CELL), y = floor((o[1] + d[1] * r - LO[1]) / CELL), z = floor((o[2] + d[2] * r - LO[2]) / CELL);
    if (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) return 0;
    const b = x + NX * (y + NY * z); if (b === last) continue; last = b;
    for (const i of boxes[b]) {
      const e1 = E1[i], e2 = E2[i], h = cross(d, e2), det = dot(e1, h); if (abs(det) < 1e-10) continue;
      const k = 1 / det, s = add(o, tris[i][0], -1), u = dot(s, h) * k; if (u < 0 || u > 1) continue;
      const q = cross(s, e1), v = dot(d, q) * k; if (v < 0 || u + v > 1) continue;
      const t = dot(e2, q) * k; if (t > 0.003 && t < far) return 1 - t / far;
    }
  }
  return 0;
}
const RAYS = 26, dirs = Array.from({ length: RAYS }, (_, i) => { const z = sqrt(1 - (i + 0.5) / RAYS), a = i * 2.399963, r = sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; });
function light(p, n) {
  const t = norm(cross(abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), b = cross(n, t), a = R() * 6.28, o = add(p, n, 0.0035);
  let s = 0;
  for (const d of dirs) { const x = d[0] * cos(a) - d[1] * sin(a), y = d[0] * sin(a) + d[1] * cos(a); s += blocked(o, add(add(mul(t, x), b, y), n, d[2]), 0.2); }
  return clamp(1 - s / RAYS);
}
const t0 = performance.now();
const aoOf = (list, folded) => { const out = new Uint8Array(list.length * 12); list.forEach((f, i) => { for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) { const b = bend(f, US[j] * 0.9, TS[k] * 0.96 + 0.02, folded); out[i * 12 + k * 3 + j] = round(255 * light(b.p, b.n)); } }); return out; };
const aoBody = aoOf(body, false), aoWing = aoOf(wing, true);

/* ---------- write the file ---------- */
const chunks = [], head = { made: "scripts/build-owl.mjs", body: body.length, wing: wing.length, at: {} };
let size = 0;
const put = (name, arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; head.at[name] = [size, arr.length]; chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; };
const i16 = (list, k) => Int16Array.from(list.flat(), (v) => round(clamp(v / k, -1, 1) * 32767)), u8 = (list) => Uint8Array.from(list, (v) => round(clamp(v) * 255));
// 8 whole numbers for place and turn, 4 for size and bend, 4 bytes for kind, 4 for the rest: 28 bytes a feather.
const pack = (list, folded) => {
  const b = new DataView(new ArrayBuffer(list.length * 28));
  list.forEach((f, i) => {
    let o = i * 28; const s = (v, k) => { b.setInt16(o, round(clamp(v / k, -1, 1) * 32767), true); o += 2; }, c = (v) => { b.setUint8(o++, round(clamp(v, 0, 255))); };
    s(f.p[0], 1.5); s(f.p[1], 1.5); s(f.p[2], 1.5); s(f.head, 1);
    f.q.forEach((v) => s(v, 1));
    c((f.L / 0.7) * 255); c((f.W / 0.05) * 255); c((((folded ? f.foldLift : f.lift) + 1.5) / 3) * 255); c((((folded ? f.foldCurl : f.curl) + 1.5) / 3) * 255);
    c(f.kind); c(f.seed); c(f.mark * 255); c(f.dark * 255);
    c(((f.cup + 1) / 2) * 255); c(f.bone ?? 0); c(f.under ?? 0); c(0);
  });
  return new Uint8Array(b.buffer);
};
put("body", pack(body, false)); put("bodyLight", aoBody);
put("wing", pack(wing, true)); put("wingLight", aoWing);
put("open", Float32Array.from(wing.flatMap((f) => [f.open.a, f.open.c, f.open.ang, f.open.up, f.open.L, f.lift, f.curl, f.cup])));
const inner = skin.pos.map((p) => add(p, grad(skinF, p), -0.007)), mesh = { pos: [...inner, ...parts.pos], nor: [...skin.pos.map((p) => grad(skinF, p)), ...parts.nor], mat: [...skin.pos.map(() => 0), ...parts.mat], head: [...skin.pos.map(headWeight), ...parts.head] };
put("meshPos", i16(mesh.pos, 1.5)); put("meshNor", Int8Array.from(mesh.nor.flat(), (v) => round(clamp(v, -1, 1) * 127)));
put("meshKind", Uint8Array.from(mesh.mat)); put("meshHead", u8(mesh.head));
put("meshLight", u8([...skin.pos.map((p) => 0.22 + 0.3 * ramp(0.05, 0.12, p[2]) * ramp(0.74, 0.80, p[1]) + 0.28 * ramp(0.10, 0.04, abs(p[1] - 0.68))), ...parts.pos.map((p, i) => light(p, parts.nor[i]))]));
put("meshTri", Uint16Array.from([...skin.tri.flat(), ...parts.tri.flat().map((i) => i + inner.length)]));
head.eye = { at: EYE, r: EYE_R, axis: EYE_AXIS };
const text = Buffer.from(JSON.stringify(head)), start = Buffer.alloc(4 + Math.ceil(text.length / 4) * 4, " "); start.writeUInt32LE(start.length - 4, 0); text.copy(start, 4);
const out = path.resolve(process.argv[2] || path.join(import.meta.dirname, "../public/owl.bin"));
fs.writeFileSync(out, zlib.gzipSync(Buffer.concat([start, ...chunks]), { level: 9 }));
console.log(`${body.length} feathers on the body, ${wing.length} on each wing, ${mesh.pos.length} points of skin; light ${Math.round(performance.now() - t0)} ms; ${(fs.statSync(out).size / 1024).toFixed(0)} KB -> ${out}`);

// A small herd of deer, on the cliffs at the end of the home page or on the foothills behind the blog, drawn as dark silhouettes in the same shade as
// the hills, with a faint moonlit edge so they read against the mist. Each deer walks a few
// steps along the ridge, stops to graze, lifts its head to look around, then walks on.

export type Deer = {
  at: number; // where it stands along its ridge: a compass direction in degrees, or a place in the photo
  from: number; to: number; // it wanders only between these two
  pace: number; // how far it walks in a second
  path?: Path; // on the cliffs: the ledge it walks on
  dir: 1 | -1; // which way along the ridge it walks
  stag: boolean;
  size: number;
  mode: "walk" | "graze" | "look";
  until: number; // seconds left in this mode
  gait: number; // the walking cycle, in radians
  head: number; // 0 head up, 1 head down to the grass
};

const animal = (at: number, from: number, to: number, pace: number, dir: 1 | -1, stag: boolean, size: number, i: number, path?: Path): Deer => ({
  at, from, to, pace, dir, stag, size, path,
  mode: i % 2 ? "graze" : "walk", until: 2 + i * 1.3, gait: i * 1.7, head: i % 2 ? 1 : 0,
});

/** A ledge: places along it as [across the photo, down the photo, metres away], in widths of the photo. */
export type Path = [number, number, number][];
// Flat stretches on top of the cliffs in the photo at the end of the page (public/gorge/end-*).
const LEDGES: Record<string, Path> = {
  peak: [[.0888, .193, 69], [.0979, .1927, 66.3], [.107, .1893, 65.9], [.1161, .1827, 66.8], [.1253, .1791, 67.4], [.1344, .1772, 68]],
  step: [[.2451, .2715, 90.7], [.2534, .2774, 90.4], [.2617, .2777, 94.5], [.27, .274, 97.8], [.2783, .2734, 97.5]],
  shoulder: [[.3337, .3236, 137.6], [.3423, .3284, 132.5], [.3509, .3326, 129.7], [.3595, .3341, 124.8], [.3681, .3371, 124.6], [.3767, .3424, 123.1], [.3853, .3471, 121.1]],
  far: [[.5255, .3912, 103.6], [.5343, .3884, 101], [.543, .3842, 99.5], [.5518, .3831, 99.2]],
  right: [[.665, .1666, 74.1], [.676, .1606, 71.1], [.6869, .1609, 68.8]],
};
/** The herd on the cliffs. focal: the lens of that photo, in widths of the photo. */
export function makeCliffHerd(focal: number): Deer[] {
  const herd: [keyof typeof LEDGES, number, 1 | -1, boolean, number][] = [
    ["peak", 0.55, 1, true, 1.05], ["peak", 0.12, 1, false, 0.92], ["step", 0.5, -1, false, 0.95],
    ["shoulder", 0.25, 1, true, 1.0], ["shoulder", 0.62, -1, false, 0.92], ["shoulder", 0.78, -1, false, 0.68],
    ["far", 0.4, 1, false, 0.95], ["right", 0.5, -1, false, 0.95],
  ];
  return herd.map(([name, t, dir, stag, size], i) => {
    const path = LEDGES[name], from = path[0][0], to = path[path.length - 1][0];
    return animal(from + (to - from) * t, from, to, (0.42 * focal) / path[0][2], dir, stag, size, i, path);
  });
}
/** The place on its ledge where a deer stands. */
export function ledgeAt(path: Path, u: number): [number, number, number] {
  let i = 1; while (i < path.length - 1 && path[i][0] < u) i++;
  const a = path[i - 1], b = path[i], t = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])));
  return [u, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function makeHerd(): Deer[] {
  const herd: [number, 1 | -1, boolean, number][] = [
    [236.4, 1, true, 1.05], [237.8, 1, false, 0.95], [239, 1, false, 0.7],
    [270.4, -1, false, 0.95], [272.2, -1, true, 1.05],
    [276.5, 1, false, 0.92],
  ];
  return herd.map(([az, dir, stag, size], i) => animal(az, az - ROAM, az + ROAM, WALK_SPEED, dir, stag, size, i));
}

const WALK_SPEED = 0.11; // degrees of compass a second, an unhurried walk
const ROAM = 3; // degrees either side of home

export function stepHerd(herd: Deer[], dt: number) {
  for (const d of herd) {
    d.until -= dt;
    if (d.until <= 0) {
      const roll = Math.random();
      if (d.mode === "walk") { d.mode = roll < 0.7 ? "graze" : "look"; d.until = 3 + Math.random() * 5; }
      else if (d.mode === "graze") { d.mode = roll < 0.5 ? "look" : "walk"; d.until = 1.5 + Math.random() * 3; }
      else { d.mode = roll < 0.6 ? "walk" : "graze"; d.until = 2 + Math.random() * 4; }
      const along = (d.at - d.from) / (d.to - d.from); // near one end of its stretch it turns back
      if (d.mode === "walk" && Math.abs(along - 0.5) > 0.3) d.dir = along > 0.5 ? -1 : 1;
      else if (d.mode === "walk" && Math.random() < 0.25) d.dir = d.dir === 1 ? -1 : 1;
    }
    if (d.mode === "walk") {
      d.at += d.dir * d.pace * dt * d.size;
      if (d.at < d.from || d.at > d.to) { d.dir = d.at > d.to ? -1 : 1; d.at = Math.min(d.to, Math.max(d.from, d.at)); }
      d.gait += dt * 6.5;
    }
    const want = d.mode === "graze" ? 1 : 0;
    d.head += (want - d.head) * (1 - Math.pow(0.04, dt));
  }
}

/**
 * Draws one deer facing +x with its hooves on y = 0, in units where the back is 10 high.
 * The caller has already moved, flipped and scaled the canvas.
 */
export function drawDeer(ctx: CanvasRenderingContext2D, d: Deer) {
  const walking = d.mode === "walk";
  ctx.lineCap = "round"; ctx.lineJoin = "round";

  // Legs: each a thigh and a shin, swinging in a walk; diagonal pairs move together.
  ctx.lineWidth = 1.1;
  const legs: [number, number, number][] = [[-4.4, 0, 1.3], [-3.6, Math.PI, 1.1], [3.6, Math.PI, 0.9], [4.4, 0, 0.9]];
  for (const [hx, off, w] of legs) {
    const ph = d.gait + off;
    const swing = walking ? Math.sin(ph) * 1.8 : 0;
    const lift = walking ? Math.max(0, Math.cos(ph)) * 0.9 : 0;
    const fx = hx + swing, fy = -lift;
    const back = hx < 0; // hind legs bend backwards at the hock
    const kx = (hx + fx) / 2 + (back ? -0.9 : 0.5), ky = -3.6 - lift * 0.4;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(hx, -7.6); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  }

  // The body: a deep chest, a level back and a rounded rump, with a short raised tail.
  ctx.beginPath();
  ctx.moveTo(-5.6, -9.4);
  ctx.bezierCurveTo(-3, -10.4, 2, -10.4, 4.6, -10);
  ctx.bezierCurveTo(6.2, -9.2, 6.4, -7.4, 5, -6.6);
  ctx.bezierCurveTo(2, -5.8, -2, -6, -4.8, -6.6);
  ctx.bezierCurveTo(-6.6, -7.2, -6.8, -8.8, -5.6, -9.4);
  ctx.closePath(); ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(-5.6, -9.2); ctx.lineTo(-6.6, -10.4); ctx.stroke();

  // Neck and head: up and alert, or down in the grass while grazing.
  const t = d.head;
  const hx = 7.6 + t * 0.6 + (walking ? Math.sin(d.gait * 2) * 0.2 : 0), hy = -14.6 + t * 13.4;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(3.8, -8.6); ctx.quadraticCurveTo(5.6 + t * 2, -12 + t * 5, hx - 0.6, hy + 0.6); ctx.stroke();
  // The head, a tapering wedge pointing forward and down towards the muzzle.
  const ang = 0.5 + t * 0.9;
  ctx.save();
  ctx.translate(hx, hy); ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(-1.2, -1.1); ctx.lineTo(2.6, -0.4); ctx.lineTo(2.8, 0.5); ctx.lineTo(-1.2, 1.1); ctx.closePath(); ctx.fill();
  // Ears, pointing up and back.
  ctx.beginPath(); ctx.moveTo(-0.9, -0.7); ctx.lineTo(-2.6, -2.6); ctx.lineTo(-0.2, -1.1); ctx.closePath(); ctx.fill();
  // A stag carries branching antlers.
  if (d.stag) {
    ctx.lineWidth = 0.55;
    for (const lean of [0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(-0.6, -1); ctx.quadraticCurveTo(-1.6 - lean, -4, -3.6 - lean, -5.6);
      ctx.moveTo(-1.1 - lean * 0.5, -2.6); ctx.lineTo(0.2 - lean, -4.2);
      ctx.moveTo(-2.2 - lean * 0.8, -4.2); ctx.lineTo(-1.6 - lean, -6);
      ctx.moveTo(-3, -5); ctx.lineTo(-4.6 - lean, -4.8);
      ctx.stroke();
    }
  }
  ctx.restore();
}

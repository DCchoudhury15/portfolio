// A small herd of deer on the near foothills, drawn as dark silhouettes in the same shade as
// the hills, with a faint moonlit edge so they read against the mist. Each deer walks a few
// steps along the ridge, stops to graze, lifts its head to look around, then walks on.

export type Deer = {
  az: number; // where it stands, as a compass direction in degrees
  home: number; // it wanders only a few degrees either side of this
  dir: 1 | -1; // which way along the ridge it walks
  stag: boolean;
  size: number;
  mode: "walk" | "graze" | "look";
  until: number; // seconds left in this mode
  gait: number; // the walking cycle, in radians
  head: number; // 0 head up, 1 head down to the grass
};

export function makeHerd(): Deer[] {
  const herd: [number, 1 | -1, boolean, number][] = [
    [236.4, 1, true, 1.05], [237.8, 1, false, 0.95], [239, 1, false, 0.7],
    [270.4, -1, false, 0.95], [272.2, -1, true, 1.05],
    [276.5, 1, false, 0.92],
  ];
  return herd.map(([az, dir, stag, size], i) => ({
    az, home: az, dir, stag, size,
    mode: i % 2 ? "graze" : "walk", until: 2 + i * 1.3, gait: i * 1.7, head: i % 2 ? 1 : 0,
  }));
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
      if (d.mode === "walk" && Math.abs(d.az - d.home) > ROAM * 0.6) d.dir = d.az > d.home ? -1 : 1;
      else if (d.mode === "walk" && Math.random() < 0.25) d.dir = d.dir === 1 ? -1 : 1;
    }
    if (d.mode === "walk") {
      d.az += d.dir * WALK_SPEED * dt * d.size;
      if (Math.abs(d.az - d.home) > ROAM) d.dir = d.az > d.home ? -1 : 1;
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

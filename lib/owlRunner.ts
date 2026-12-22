import { loadOwl, paintOwl, REST, type OwlModel, type OwlPose } from "@/lib/owl3d";
import { playOwl, type OwlCall } from "@/lib/hoot";

/* What the owl does, wherever it lives: on the home page it sits on the pine's branches, on the blog
   on pictures and titles. Given a list of perches it sits on one, breathes, blinks, watches the
   pointer, looks round and preens. It flies to a better perch when you scroll, and answers a click
   with a call. lib/owl3d.ts draws it.

   Every frame works out how the owl should hold itself (`aim`) and the owl moves smoothly towards
   that, so it never jumps, even when one thing interrupts another. */

export type Perch = { x: number; y: number; ledge?: { thick: number; slope: number } };

export type OwlOptions = {
  owl: HTMLElement; // a point that moves: the owl's feet
  hit: HTMLElement; // takes clicks
  size: number; // CSS pixels from feet to crown
  /** Where the owl can sit right now, in the owl's own coordinates. */
  perches: () => Perch[];
  /** Which perch to be on now; `current` is -1 before the first one. */
  choose: (perches: Perch[], current: number) => number;
  /** Perches worth flying to when clicked (on screen, not the current one). */
  nearby: (perches: Perch[], current: number) => number[];
  /** Which side it leaves a perch on: -1 left, 1 right. */
  side: (from: Perch, to: Perch) => number;
};

// The room the owl needs round its feet, in owl heights: left/right, above, below.
const SITTING = { x: 0.56, up: 1.24, down: 0.34 }, WINGS = { x: 1.62, up: 1.86, down: 0.72 };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const between = (a: number, b: number) => a + Math.random() * (b - a);

// How quickly each part follows its aim, per second.
const QUICK: Partial<Record<keyof OwlPose, number>> = { fold: 9, flap: 30, raise: 9, lag: 30, twist: 14, fan: 7, tail: 7, legs: 11, puff: 6, pitch: 7, roll: 6, yaw: 5, sink: 12, air: 9, pupil: 3 };

export type OwlRun = { refresh: () => void; stop: () => void };

/** Fetches the owl and starts it once the page has settled. Returns a way to stop it at any point. */
export function hatchOwl(o: OwlOptions) {
  let run: OwlRun | null = null, gone = false;
  const start = (model: OwlModel) => { if (!gone) run = runOwl(o, model, () => lost(model)); };
  // Browsers drop drawings to save memory, mostly on phones: start again once the page is looked at.
  const lost = (model: OwlModel) => {
    run?.stop(); run = null;
    if (document.hidden) document.addEventListener("visibilitychange", () => start(model), { once: true });
    else setTimeout(() => start(model), 600);
  };
  const ready = new Promise<void>((done) => { if ("requestIdleCallback" in window) requestIdleCallback(() => done(), { timeout: 1500 }); else setTimeout(done, 300); });
  Promise.all([loadOwl(), ready]).then(([model]) => start(model)).catch((e) => console.warn("The owl stayed away.", e));
  return { refresh: () => run?.refresh(), stop: () => { gone = true; run?.stop(); } };
}

/** Starts the owl. Returns `refresh` (call it when perches move) and `stop`, or null without WebGL 2. */
export function runOwl(o: OwlOptions, model: OwlModel, onLost?: () => void): OwlRun | null {
  const { owl, hit, size } = o;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.createElement("canvas"), painter = paintOwl(canvas, model);
  if (!painter) return null;
  let over = false;
  canvas.addEventListener("webglcontextlost", () => { if (!over) onLost?.(); });
  owl.prepend(canvas);

  const pose: OwlPose = { ...REST }, aim: OwlPose = { ...REST };
  let x = 0, y = 0, current = -1, big = 1, raf = 0, before = 0, frame = 0, clock = 0;

  /* ----- the canvas: small while it sits, large while the wings are open ----- */
  let room = SITTING, width = 0, height = 0, ratio = 1, fresh = false;
  const makeRoom = (next: typeof SITTING) => {
    room = next; fresh = false; // the canvas is empty until the next picture
    width = Math.ceil(room.x * 2 * size); height = Math.ceil((room.up + room.down) * size);
    // Drawn larger than shown, so the fine feathers stay crisp; less so while everything is moving.
    ratio = Math.min((devicePixelRatio || 1) * (room === SITTING ? 1.7 : 1.15), Math.sqrt((room === SITTING ? 420000 : 760000) / (width * height)));
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, left: `${-width / 2}px`, top: `${-room.up * size}px` });
  };
  const place = () => { owl.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`; };
  const draw = () => { fresh = true; painter.draw(pose, { width, height, x: width / 2, y: room.up * size, size: size * big, ratio, ledge: air ? undefined : o.perches()[current]?.ledge }); };

  /* ----- the head: turns on a spring, quick and then still, the way owls do ----- */
  const head = { yaw: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0 }; // where it looks, seen from the page (0 is at you)
  const look = { yaw: 0, pitch: 0, roll: 0 };
  const turnHead = (dt: number) => {
    const k = 130, c = 20;
    head.vy = clamp(head.vy + ((look.yaw - head.yaw) * k - head.vy * c) * dt, -9, 9); head.yaw += head.vy * dt;
    head.vp += ((look.pitch - head.pitch) * k - head.vp * c) * dt; head.pitch += head.vp * dt;
    head.vr += ((look.roll - head.roll) * k * 0.6 - head.vr * c * 0.8) * dt; head.roll += head.vr * dt;
    // However the body leans, the head keeps its own level.
    pose.headYaw = clamp(head.yaw - pose.yaw, -3.3, 3.3);
    pose.headPitch = clamp(head.pitch - pose.pitch * 0.9, -0.95, 0.75);
    pose.headRoll = head.roll - pose.roll * 0.9;
  };

  /* ----- blinking ----- */
  let blinkAt = 2, blinkLong = 0.24;
  const blink = (long = 0.24) => { blinkAt = clock; blinkLong = long; };
  const lids = () => {
    const t = (clock - blinkAt) / blinkLong;
    if (t > 1) { blinkAt = clock + (Math.random() < 0.2 ? 0.25 : between(2.4, 6.5)); blinkLong = Math.random() < 0.25 ? 0.75 : 0.24; }
    return t > 0 && t < 1 ? Math.min(ramp(0, 0.35, t), 1 - ramp(0.45, 1, t)) : 0;
  };

  /* ----- what it does while it sits: one act at a time; t counts seconds, true means done ----- */
  type Act = (t: number) => boolean;
  let act: Act | null = null, actFrom = 0, nextAct = 1.6, last = "";
  const begin = (a: Act) => { act = a; actFrom = clock; };
  const glance = (yaw: number, pitch: number, roll: number, hold: number): Act => (t) => { look.yaw = yaw; look.pitch = pitch; look.roll = roll; return t > hold; };
  // Turns its head right round to look behind, holds, and turns back.
  const behind = (dir: number): Act => (t) => { look.yaw = t < 0.35 ? dir * 0.9 : t < 2.1 ? dir * 3.05 + aim.yaw * 0.3 : t < 2.45 ? dir * 0.9 : 0; look.pitch = 0; look.roll = 0; return t > 2.9; };
  // Runs its beak through the shoulder feathers.
  const preen = (dir: number): Act => (t) => { const on = t > 0.4 && t < 2.3; look.yaw = dir < 0 ? -1.75 : 1.3; look.pitch = 0.30 + (on ? 0.06 * Math.sin(t * 21) : 0); look.roll = dir * 0.28 + (on ? 0.05 * Math.sin(t * 13) : 0); aim.puff = 0.5; return t > 2.7; };
  // Raises every feather, shakes, and settles.
  const rouse: Act = (t) => { aim.puff = t < 1.0 ? 1 : 0; aim.yaw = REST.yaw + (t > 0.35 && t < 1.0 ? 0.13 * Math.sin((t - 0.35) * 46) : 0); look.yaw = 0; look.pitch = 0.1; look.roll = 0; return t > 1.5; };
  // Opens both wings, holds them high like the bird on a coat of arms, and folds them again.
  const spread = (hold: number): Act => (t) => {
    const on = t < hold;
    if (room !== WINGS) makeRoom(WINGS);
    aim.fold = on ? 0 : 1; aim.raise = on ? 1.08 : 0.4; aim.flap = 0.24 + (on ? 0.045 * Math.sin(t * 9) * ramp(0.2, 0.6, t) : 0); aim.lag = on ? -0.20 : 0; aim.fan = on ? 1 : 0; aim.yaw = -0.12; aim.sink = on ? -0.015 : 0.02;
    look.yaw = 0; look.pitch = on ? -0.10 : 0; look.roll = 0;
    return t > hold + 0.75;
  };
  // Leans in and calls: a nod for every hoot.
  const hoot = (beats: number[], end: number): Act => (t) => { const b = Math.max(0, ...beats.map((at) => ramp(at - 0.08, at + 0.05, t) * (1 - ramp(at + 0.16, at + 0.42, t)))); aim.pitch = 0.20 * ramp(0, 0.15, t) * (1 - ramp(end - 0.4, end, t)) + 0.08 * b; aim.puff = 0.35 + 0.5 * b; look.yaw = 0; look.pitch = 0.05 + 0.10 * b; look.roll = 0; aim.tail = -0.25 * b; return t > end; };
  // Crouches, puffs up and claps its beak.
  const threaten: Act = (t) => { aim.puff = t < 1.3 ? 1.25 : 0; aim.sink = t < 1.3 ? 0.05 : 0; aim.pitch = t < 1.3 ? 0.16 : 0; aim.pupil = 0; look.yaw = 0; look.pitch = 0.10 + (t < 1.1 ? 0.05 * Math.max(0, Math.sin(t * 24)) : 0); look.roll = 0; return t > 1.7; };

  const idle = () => {
    const roll = Math.random(), dir = Math.random() < 0.5 ? -1 : 1;
    const picks: [string, number, () => Act][] = [
      ["you", 0.22, () => glance(0, 0, 0, between(0.8, 2))],
      ["side", 0.26, () => glance(dir * between(0.5, 1.25), between(-0.15, 0.3), 0, between(0.8, 1.9))],
      ["tilt", 0.14, () => glance(dir * 0.12, 0.04, dir * between(0.28, 0.45), between(0.9, 1.5))],
      ["down", 0.10, () => glance(dir * 0.5, 0.5, 0, between(0.7, 1.3))],
      ["behind", 0.10, () => behind(dir)],
      ["preen", 0.09, () => preen(dir)],
      ["rouse", 0.06, () => rouse],
      ["spread", 0.03, () => spread(1.3)],
    ];
    let sum = 0;
    for (const [name, share, make] of picks) { sum += share; if (roll < sum) { if (name === last && name !== "side") break; last = name; begin(make()); return; } }
    last = "you"; begin(glance(0, 0, 0, 1));
  };

  /* ----- the pointer: it watches it ----- */
  const eye = { x: 0, y: 0, at: -99, seen: false };
  const onMove = (e: PointerEvent) => { if (e.pointerType === "touch") return; eye.x = e.clientX; eye.y = e.clientY; eye.at = clock; eye.seen = true; };
  const watch = () => {
    // Owls look in small jumps: the head only moves once the pointer has gone some way.
    const r = owl.getBoundingClientRect(), dx = eye.x - r.left, dy = eye.y - (r.top - size * 0.84), far = 300 + size;
    const yaw = clamp(Math.atan2(dx, far), -1.2, 1.2), pitch = clamp(Math.atan2(dy, far), -0.5, 0.55) * (1 - 0.45 * Math.abs(yaw));
    if (Math.abs(yaw - look.yaw) + Math.abs(pitch - look.pitch) > 0.10) { look.yaw = yaw; look.pitch = pitch; }
    look.roll = 0;
    aim.pupil = Math.hypot(dx, dy) < size ? 1 : REST.pupil;
  };

  /* ----- flying ----- */
  type Flight = { t: number; long: number; wait: number; x0: number; y0: number; vx0: number; vy0: number; vx1: number; vy1: number; side: number; climb: boolean };
  let air: Flight | null = null, beat = 0, power = 0, vx = 0, vy = 0, landed = -9;
  const flyTo = (i: number) => {
    const b = o.perches()[i];
    if (!b) return;
    const from = { x, y };
    current = i;
    if (calm) { x = b.x; y = b.y; place(); draw(); return; }
    const d = Math.hypot(b.x - x, b.y - y), side = o.side(from, b), climb = b.y < y - 40, moving = air && air.wait <= 0;
    act = null;
    air = {
      t: 0, long: clamp(0.80 + d * 0.0011, 1.0, 1.95), wait: moving ? 0 : 0.20, x0: x, y0: y, side, climb,
      // It leaves outwards with a hop, and comes in from outside and below, rising to the perch.
      vx0: moving ? vx : side * (230 + 0.42 * d), vy0: moving ? vy : -(150 + (climb ? 0.7 * d : 0)),
      vx1: -side * (150 + 0.26 * d), vy1: -(climb ? 90 : 170 + 0.16 * d),
    };
    if (!moving) beat = -Math.PI / 2;
    owl.classList.add("flying");
    if (room !== WINGS) makeRoom(WINGS);
  };
  const fly = (dt: number) => {
    const f = air!, to = o.perches()[current];
    if (!to) return;
    if (f.wait > 0) { // crouch, look where it is going, wings coming up
      f.wait -= dt;
      const w = 1 - f.wait / 0.20;
      aim.sink = 0.09; aim.pitch = 0.22; aim.fold = w > 0.25 ? 0 : 1; aim.raise = 0.75; aim.flap = -0.55; aim.lag = 0.2; aim.fan = 0.5; aim.puff = 0; aim.tail = 0;
      look.yaw = clamp((to.x - f.x0 + f.side * 260) / 420, -1, 1); look.pitch = clamp((to.y - f.y0) / 700, -0.4, 0.55); look.roll = 0;
      return;
    }
    f.t += dt;
    const u = Math.min(1, f.t / f.long), T = f.long, u2 = u * u, u3 = u2 * u;
    const at = (p0: number, v0: number, p1: number, v1: number) => (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * T * v0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * T * v1;
    const nx = at(f.x0, f.vx0, to.x, f.vx1), ny = at(f.y0, f.vy0, to.y, f.vy1);
    if (dt > 0) { vx = (nx - x) / dt; vy = (ny - y) / dt; }
    x = nx; y = ny; place();
    const left = f.long - f.t, flare = 1 - ramp(0.10, 0.48, left), start = 1 - ramp(0.25, 0.6, f.t);
    big = 1 + 0.13 * Math.sin(Math.PI * u);
    // Strong strokes to leave and to climb, a glide on the way down, short braking strokes at the end.
    const want = Math.max(start, f.climb ? 0.85 : 0.22, flare * 0.55);
    power += (want - power) * (1 - Math.exp(-7 * dt));
    beat += dt * Math.PI * 2 * mix(2.1, 3.0, Math.max(start, flare * 0.8));
    const s = Math.sin(beat - 0.35 * Math.cos(beat)), c = Math.cos(beat), rising = Math.max(0, -c);
    aim.flap = mix(-0.10, 0.30, flare) + 0.82 * power * s; aim.lag = -0.62 * power * c - 0.10; aim.raise = mix(0.16, 0.55, flare); aim.twist = -0.18 * power * c;
    aim.fold = 0.30 * power * rising * (1 - flare); aim.fan = mix(0.35, 1, flare); aim.tail = mix(0.1, 0.55, flare);
    aim.legs = left < 0.46 ? -1 : 1; aim.air = 1; aim.sink = 0; aim.puff = 0;
    aim.pitch = mix(0.62, -0.20, flare); aim.yaw = clamp(vx / 760, -0.75, 0.75) * (1 - flare) + REST.yaw * flare; aim.roll = clamp(-vx / 1500, -0.32, 0.32) * (1 - flare);
    look.yaw = mix(clamp(vx / 900, -0.6, 0.6), 0, flare); look.pitch = mix(0.10, 0.18, flare); look.roll = 0;
    if (u >= 1) { // touch down
      air = null; landed = clock; x = to.x; y = to.y; big = 1; vx = vy = 0; pose.sink = 0.075; place();
      owl.classList.remove("flying");
      nextAct = clock + between(1.6, 3);
      settle();
    }
  };

  /* ----- one frame ----- */
  const CHANNELS = Object.keys(QUICK) as (keyof OwlPose)[];
  const still = () => !air && !act && clock - landed > 1.3 && Math.abs(head.vy) + Math.abs(head.vp) < 0.05;
  const visible = () => { const r = owl.getBoundingClientRect(); return r.top > -size && r.top < innerHeight + size * 1.4; };
  const step = (now: number) => {
    raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - before) / 1000); before = now; clock += dt; frame++;
    if (!air && !visible()) return;
    if (air) fly(dt);
    else {
      Object.assign(aim, REST);
      const since = clock - landed;
      if (since < 0.16) { aim.fold = 0; aim.raise = 0.6; aim.flap = 0.25; aim.fan = 1; }
      if (act) { if (act(clock - actFrom)) { act = null; nextAct = clock + between(0.7, 2.6); } }
      else if (eye.seen && clock - eye.at < 3.5) { watch(); nextAct = Math.max(nextAct, clock + 0.6); }
      else if (clock > nextAct) idle();
      if (room === WINGS && !act && since > 1.2 && pose.fold > 0.998) { pose.fold = 1; makeRoom(SITTING); }
    }
    aim.breath = Math.sin(clock * 1.75);
    for (const k of CHANNELS) pose[k] += (aim[k] - pose[k]) * (1 - Math.exp(-(QUICK[k] ?? 8) * dt));
    pose.breath = aim.breath; pose.lid = air ? 0 : lids();
    if (!air && Math.abs(pose.legs) < 0.01) pose.legs = 0;
    turnHead(dt);
    if (fresh && still() && frame % 2) return; // breathing needs only every second frame
    draw();
  };

  /* ----- start: already perched, no flight ----- */
  const first = o.perches();
  if (!first.length) { canvas.remove(); painter.stop(); return { refresh: () => {}, stop: () => {} }; }
  current = o.choose(first, -1);
  x = first[current].x; y = first[current].y;
  makeRoom(SITTING); place(); pose.headYaw = -pose.yaw; draw();
  owl.classList.add("on");
  if (!calm) { before = performance.now(); raf = requestAnimationFrame(step); }

  const settle = () => {
    const list = o.perches();
    if (!list.length) return;
    const next = o.choose(list, current);
    if (next !== current) flyTo(next);
  };
  addEventListener("scroll", settle, { passive: true });
  addEventListener("resize", settle);
  addEventListener("pointermove", onMove, { passive: true });

  /* ----- a click: a call and an answer, never the same twice running ----- */
  let lastCall = -1;
  const onClick = () => {
    if (air) return;
    let pick = Math.floor(Math.random() * 4);
    if (pick === lastCall) pick = (pick + 1) % 4;
    lastCall = pick;
    playOwl((["horned", "hoot", "clack", "kewick"] as OwlCall[])[pick]);
    if (calm) return;
    if (pick === 0) begin(spread(2.2));
    else if (pick === 1) begin(hoot([0.08, 0.50], 1.5));
    else if (pick === 2) begin(threaten);
    else { const near = o.nearby(o.perches(), current); if (near.length) flyTo(near[Math.floor(Math.random() * near.length)]); else begin(spread(1.4)); }
  };
  hit.addEventListener("click", onClick);

  return {
    /** The perches moved (layout changed): sit on the same perch at its new place. */
    refresh: () => {
      if (air) return;
      const list = o.perches();
      if (!list.length) return;
      if (!list[current]) current = o.choose(list, -1);
      x = list[current].x; y = list[current].y;
      place(); if (calm) draw();
      settle();
    },
    stop: () => {
      over = true;
      cancelAnimationFrame(raf);
      removeEventListener("scroll", settle); removeEventListener("resize", settle); removeEventListener("pointermove", onMove);
      hit.removeEventListener("click", onClick);
      painter.stop(); canvas.remove(); owl.classList.remove("on", "flying");
    },
  };
}

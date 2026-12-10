import { drawOwl, OWL_BOX, type OwlPose } from "@/lib/owlArt";
import { playOwl, type OwlCall } from "@/lib/hoot";

/* What the snowy owl does, wherever it lives: on the home page it perches on the pine's branches,
   on the blog it perches on pictures and titles. Given a list of perches, it sits on one, blinks,
   looks around and preens while it waits, flies to a better perch when you scroll, and reacts with
   a call when you click it. */

export type Perch = { x: number; y: number };

/** Paints one pose of the snowy owl, lit by the same cool moonlight as the night sky. */
export function paintOwl(pose: OwlPose, owlScale: number) {
  const scale = owlScale * 2;
  const c = document.createElement("canvas");
  c.width = Math.round(OWL_BOX.w * scale); c.height = Math.round(OWL_BOX.h * scale);
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);
  drawOwl(ctx, pose);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = "rgba(70,92,150,.12)";
  ctx.fillRect(0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

export type OwlOptions = {
  owl: HTMLElement; // positioned box that moves
  img: HTMLImageElement; // shows the current pose
  hit: HTMLElement; // takes clicks
  frames: Record<OwlPose, string>;
  scale: number; // CSS pixels per unit of the owl's drawing box
  /** Where the owl can sit right now, in the owl box's own coordinates. */
  perches: () => Perch[];
  /** Which perch to be on now; `current` is -1 before the first one. */
  choose: (perches: Perch[], current: number) => number;
  /** Perches worth flying to when clicked (on screen, not the current one). */
  nearby: (perches: Perch[], current: number) => number[];
  /** The bend of a flight from one perch to another, as a curve control point. */
  swoop: (x0: number, y0: number, x2: number, y2: number) => Perch;
};

/** Starts the owl. Returns `refresh` (call it when perches move) and `stop`. */
export function runOwl(o: OwlOptions) {
  const { owl, img, hit, frames, scale } = o;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let x = 0, y = 0, current = -1, raf = 0, flap = 0, idle = 0;

  const place = () => { owl.style.transform = `translate3d(${x - (OWL_BOX.w * scale) / 2}px, ${y - OWL_BOX.feetY * scale}px, 0)`; };
  const show = (pose: OwlPose) => { img.src = frames[pose]; };
  const play = (steps: [OwlPose, number][], then: () => void) => {
    const [pose, ms] = steps[0];
    show(pose);
    idle = window.setTimeout(() => (steps.length > 1 ? play(steps.slice(1), then) : then()), ms);
  };
  // The owl twists its head right round to look behind it, holds, and turns back.
  const twist = (): [OwlPose, number][] => {
    const [look, sideways]: [OwlPose, OwlPose] = Math.random() < 0.5 ? ["lookL", "sideL"] : ["lookR", "sideR"];
    return [[look, 140], [sideways, 140], ["back", 1300], [sideways, 140], [look, 140], ["perch", 200], ["blink", 140]];
  };
  // While perched, every few seconds: blink, glance left or right, cock its head, or preen.
  const nextIdle = () => {
    idle = window.setTimeout(() => {
      const v = Math.random(), side: OwlPose = Math.random() < 0.5 ? "lookL" : "lookR", other: OwlPose = side === "lookL" ? "lookR" : "lookL";
      const nibble: [OwlPose, number][] = [];
      for (let k = 0; k < 8; k++) nibble.push([k % 2 ? "preen2" : "preen1", 140 + Math.random() * 120]);
      const routine: [OwlPose, number][] =
        v < 0.26 ? [["blink", 150]] :
        v < 0.48 ? [[side, 900 + Math.random() * 700], ["perch", 250]] :
        v < 0.62 ? [[side, 800], ["perch", 200], [other, 900], ["perch", 200]] :
        v < 0.74 ? [["tilt", 1100], ["perch", 200]] :
        v < 0.86 ? twist() :
        [...nibble, ["perch", 300], ["blink", 150]];
      play(routine, () => { show("perch"); nextIdle(); });
    }, 2200 + Math.random() * 2600);
  };
  // Wingbeats while flying.
  const startFlap = () => {
    clearTimeout(idle);
    clearInterval(flap);
    const beat: OwlPose[] = ["mid", "up", "mid", "down"];
    let k = 0;
    show("up");
    flap = window.setInterval(() => show(beat[k++ % beat.length]), 110);
  };
  const stopFlap = () => { clearInterval(flap); show("perch"); if (!reduced) nextIdle(); };

  const flyTo = (i: number) => {
    const list = o.perches();
    if (!list[i]) return;
    current = i;
    const b = list[i];
    if (reduced) { x = b.x; y = b.y; place(); return; }
    cancelAnimationFrame(raf);
    const x0 = x, y0 = y, x2 = b.x, y2 = b.y;
    const { x: cx, y: cy } = o.swoop(x0, y0, x2, y2);
    const dur = Math.min(1800, 700 + Math.hypot(x2 - x0, y2 - y0) * 0.45);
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
  const first = o.perches();
  if (!first.length) return { refresh: () => {}, stop: () => {} };
  current = o.choose(first, -1);
  x = first[current].x; y = first[current].y;
  place();
  show("perch");
  owl.classList.add("on");
  if (!reduced) nextIdle();

  const onScroll = () => {
    const list = o.perches();
    if (!list.length) return;
    const next = o.choose(list, current);
    if (next !== current) flyTo(next);
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll);

  // Clicking the owl: a startled squash and a hoot, a head twist with a great horned owl's call,
  // puffing up with bill clacks, or "ke-wick!" and a flight to another perch. Never the same twice running.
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
      play(twist(), settle);
    } else if (pick === 2) {
      img.animate([{ transform: "scale(1)" }, { transform: "scale(1.1, 1.06)", offset: 0.3 }, { transform: "scale(1.1, 1.06)", offset: 0.7 }, { transform: "scale(1)" }], { duration: 1500, easing: "ease-in-out" });
      const nibble: [OwlPose, number][] = [];
      for (let n = 0; n < 6; n++) nibble.push([n % 2 ? "preen2" : "preen1", 170]);
      play([...nibble, ["perch", 200], ["blink", 140]], settle);
    } else {
      const near = o.nearby(o.perches(), current);
      flyTo(near.length ? near[Math.floor(Math.random() * near.length)] : current);
    }
  };
  hit.addEventListener("click", onClick);

  return {
    /** The perches moved (layout changed): sit on the same perch at its new place. */
    refresh: () => {
      if (raf) return;
      const list = o.perches();
      if (!list.length) return;
      if (!list[current]) current = o.choose(list, -1);
      x = list[current].x; y = list[current].y;
      place();
      onScroll();
    },
    stop: () => {
      cancelAnimationFrame(raf); clearInterval(flap); clearTimeout(idle);
      removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll);
      hit.removeEventListener("click", onClick);
    },
  };
}

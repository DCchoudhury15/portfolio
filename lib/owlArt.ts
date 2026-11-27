// Paints a snowy owl on a canvas, like an illustration: thousands of soft feather strokes,
// moonlight from the upper left, dark crescent spots on the crown, rows of dark bars on the
// wings, and the deep-set yellow eyes under heavy feathered brows that give an owl its stare.
//
// The owl is drawn in a 520 x 310 box with its feet at (260, 306). Poses: perched,
// perched with eyes shut (for blinking), looking left and right, a cocked head, two preening
// frames (head dipped to the shoulder, nibbling its feathers), and three wingbeat frames for flying.

export type OwlPose = "perch" | "blink" | "lookL" | "lookR" | "sideL" | "sideR" | "back" | "tilt" | "preen1" | "preen2" | "up" | "mid" | "down";
export const OWL_POSES: OwlPose[] = ["perch", "blink", "lookL", "lookR", "sideL", "sideR", "back", "tilt", "preen1", "preen2", "up", "mid", "down"];
export const OWL_BOX = { w: 520, h: 330, feetY: 306 };
// The owl is drawn around x = 150, y up to 240; this moves it to the middle of the larger box.
const SHIFT_X = 110, SHIFT_Y = 70;

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const INK = "#2a231c"; // the dark brown-black of the spots and bars

// The body below the head: broad rounded shoulders and a full chest. The head is drawn on top
// separately, so it can turn, tilt and dip down to preen.
function bodyPath(ctx: CanvasRenderingContext2D, flying: boolean) {
  const bottom = flying ? 222 : 234;
  ctx.beginPath();
  ctx.moveTo(150, 90);
  ctx.bezierCurveTo(182, 90, 204, 98, 210, 116);
  ctx.bezierCurveTo(214, 154, 206, 194, 184, bottom - 12);
  ctx.bezierCurveTo(174, bottom - 3, 162, bottom, 150, bottom);
  ctx.bezierCurveTo(138, bottom, 126, bottom - 3, 116, bottom - 12);
  ctx.bezierCurveTo(94, 194, 86, 154, 90, 116);
  ctx.bezierCurveTo(96, 98, 118, 90, 150, 90);
  ctx.closePath();
}

// A dark crescent spot, the snowy owl's markings.
function spot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number, alpha = 0.85) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.5, size * 0.55, 0, 0, Math.PI);
  ctx.ellipse(0, -size * 0.25, size * 1.2, size * 0.3, 0, Math.PI, 0, true);
  ctx.fill();
  ctx.restore();
}

// Soft white feathers over a shape: short strokes that run down and slightly outwards.
function feathers(ctx: CanvasRenderingContext2D, r: () => number, x0: number, y0: number, x1: number, y1: number, count: number, cx: number) {
  ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0);
    const tilt = (x - cx) * 0.012, len = 5 + r() * 8;
    ctx.strokeStyle = r() < 0.6 ? `rgba(255,255,255,${0.25 + r() * 0.35})` : `rgba(170,166,160,${0.12 + r() * 0.15})`;
    ctx.lineWidth = 0.8 + r() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + tilt * len * 0.5, y + len * 0.6, x + tilt * len, y + len);
    ctx.stroke();
  }
}

// One spread wing, shoulder at the origin, reaching out along -x: a long, smooth, mostly white
// wing with a few dark spots, ending in separate "finger" feathers with dark tips.
function wing(ctx: CanvasRenderingContext2D, r: () => number) {
  // The fingers at the tip, drawn first so the rest of the wing overlaps their roots.
  for (let k = 0; k < 7; k++) {
    const t = k / 6, ang = Math.PI + 0.03 - t * 0.55, len = 112 - t * 28;
    ctx.save();
    ctx.translate(-104 + t * 8, t * 16);
    ctx.rotate(ang);
    const fg = ctx.createLinearGradient(0, 0, len, 0);
    fg.addColorStop(0, "#f7f5f1"); fg.addColorStop(0.75, "#ebe8e2"); fg.addColorStop(1, "#7d7a74");
    ctx.fillStyle = fg; ctx.strokeStyle = "rgba(120,114,106,.35)"; ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.quadraticCurveTo(len * 0.6, -7, len, -1.2);
    ctx.quadraticCurveTo(len + 3, 0, len, 1.2);
    ctx.quadraticCurveTo(len * 0.6, 6.5, 0, 6);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // A dark spot or two near the tip.
    ctx.fillStyle = INK; ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.ellipse(len * 0.7, 0, 3.2, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    if (k % 2 === 0) { ctx.beginPath(); ctx.ellipse(len * 0.48, 0, 2.6, 3.2, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // The broad inner wing: one smooth shape, softly shaded towards its trailing edge.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(8, -9);
  ctx.bezierCurveTo(-36, -22, -84, -18, -118, -4);
  ctx.bezierCurveTo(-124, 10, -120, 30, -110, 44);
  ctx.bezierCurveTo(-74, 58, -34, 56, 8, 34);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -16, 0, 58);
  g.addColorStop(0, "#ffffff"); g.addColorStop(0.55, "#f3f1ec"); g.addColorStop(1, "#d6d2ca");
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = "rgba(120,114,104,.35)"; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.clip();
  // Soft feather texture, running back along the wing, and faint feather edges near the back.
  ctx.lineCap = "round";
  for (let k = 0; k < 700; k++) {
    const x = -124 + r() * 134, y = -18 + r() * 76, len = 6 + r() * 9;
    ctx.strokeStyle = r() < 0.65 ? `rgba(255,255,255,${0.3 + r() * 0.35})` : `rgba(160,154,146,${0.1 + r() * 0.1})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 1, y + len * 0.5, x + 3, y + len); ctx.stroke();
  }
  // A few dark spots, sparse like a male snowy owl's.
  for (let k = 0; k < 14; k++) spot(ctx, -10 - r() * 100, 4 + r() * 34, 2 + r() * 1.4, 0.1, 0.55);
  ctx.restore();
}

// How the head sits in each pose: how far the face has turned (-1 left to 1 right, and past that
// on its way round to the back), where the head has moved, how far it has rotated, whether the
// eyes are shut, and whether the owl has twisted its head right round to look behind it.
type Head = { turn: number; dx: number; dy: number; rot: number; shut: boolean; back?: boolean };
const HEAD: Record<OwlPose, Head> = {
  perch: { turn: 0, dx: 0, dy: 0, rot: 0, shut: false },
  blink: { turn: 0, dx: 0, dy: 0, rot: 0, shut: true },
  lookL: { turn: -1, dx: -2, dy: 0, rot: -0.06, shut: false },
  lookR: { turn: 1, dx: 2, dy: 0, rot: 0.06, shut: false },
  sideL: { turn: -1.75, dx: -3, dy: 0, rot: -0.04, shut: false },
  sideR: { turn: 1.75, dx: 3, dy: 0, rot: 0.04, shut: false },
  back: { turn: 0, dx: 0, dy: 0, rot: 0, shut: false, back: true },
  tilt: { turn: 0.25, dx: 0, dy: 2, rot: -0.32, shut: false },
  preen1: { turn: 0.9, dx: 7, dy: 12, rot: 0.5, shut: true },
  preen2: { turn: 1, dx: 10, dy: 15, rot: 0.62, shut: true },
  up: { turn: 0, dx: 0, dy: 0, rot: 0, shut: false },
  mid: { turn: 0, dx: 0, dy: 0, rot: 0, shut: false },
  down: { turn: 0, dx: 0, dy: 0, rot: 0, shut: false },
};

// How much bigger than life-size the eyes are drawn, for a wide-eyed owl's stare.
const EYE = 2;
const RING = 1.5; // the feather rings round the eyes grow less, so they stay inside the head

// A broad, flat-topped head with squared corners under the tufts, and a full lower lobe that lies
// over the shoulders, so head and body blend into one shape with no neck.
function headShape(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(150, 52);
  ctx.bezierCurveTo(134, 51, 118, 48, 104, 42);
  ctx.bezierCurveTo(101, 58, 100, 82, 101, 100);
  ctx.bezierCurveTo(102, 116, 108, 128, 120, 135);
  ctx.bezierCurveTo(138, 142, 162, 142, 180, 135);
  ctx.bezierCurveTo(192, 128, 198, 116, 199, 100);
  ctx.bezierCurveTo(200, 82, 199, 58, 196, 42);
  ctx.bezierCurveTo(182, 48, 166, 51, 150, 52);
  ctx.closePath();
}

// The head: round and white, with dark specks on the crown and the face turned by `turn`. With
// `back`, the owl has twisted its head right round and we see only the back of it.
function drawHead(ctx: CanvasRenderingContext2D, r: () => number, turn: number, shut: boolean, back = false) {
  const face = (x: number) => 150 + (x - 150) * (1 - 0.22 * Math.abs(turn)) + turn * 16;
  // Ear tufts: a few stiff, pointed feathers at each top corner of the head, streaked dark
  // down the middle. Drawn first so the head covers their roots.
  for (const s of [-1, 1]) {
    const cx = 150 + s * 42 + turn * 5;
    for (let k = 0; k < 3; k++) {
      const bx = cx - s * (10 - k * 5), tx = cx + s * (2 + k * 5), ty = 22 + k * 7;
      ctx.save();
      const g = ctx.createLinearGradient(0, ty, 0, 58);
      g.addColorStop(0, "#9b958b"); g.addColorStop(0.35, "#e4e1da"); g.addColorStop(1, "#f6f5f1");
      ctx.fillStyle = g; ctx.strokeStyle = "rgba(90,84,76,.55)"; ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(bx - 6, 58);
      ctx.quadraticCurveTo(bx - 4 + (tx - bx) * 0.4, 40, tx, ty);
      ctx.quadraticCurveTo(bx + 5 + (tx - bx) * 0.5, 42, bx + 6, 58);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(42,35,28,.6)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(bx, 54); ctx.quadraticCurveTo(bx + (tx - bx) * 0.45, 40, tx, ty + 2); ctx.stroke();
      ctx.restore();
    }
  }
  ctx.save();
  headShape(ctx);
  const base = ctx.createRadialGradient(134, 66, 6, 150, 96, 70);
  base.addColorStop(0, "#ffffff"); base.addColorStop(0.65, "#f4f3ef"); base.addColorStop(1, "#e2dfd8");
  ctx.fillStyle = base; ctx.fill();
  ctx.clip();
  feathers(ctx, r, 100, 38, 200, 142, 1100, 150);
  // Soft feather tips along the lower edge, so it melts into the chest.
  ctx.restore();
  ctx.save();
  ctx.lineCap = "round";
  for (let k = 0; k < 60; k++) {
    const t = r(), x = 118 + t * 64, y = 128 + Math.sin(t * Math.PI) * 10 + r() * 4;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 + r() * 0.4})`; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.quadraticCurveTo(x + (x - 150) * 0.03, y, x + (x - 150) * 0.05, y + 6); ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.ellipse(150, 82, 46, 38, 0, 0, Math.PI * 2); ctx.clip();
  for (let k = 0; k < 26; k++) {
    const a = Math.PI * (1.1 + r() * 0.8), d = 16 + r() * 20;
    spot(ctx, 150 - turn * 10 + Math.cos(a) * d * 1.3, 80 + Math.sin(a) * d, 1.1 + r() * 0.9, (r() - 0.5) * 0.6, 0.7);
  }
  ctx.restore();

  if (back) {
    // The back of the head: more dark flecks all over, and a soft shadow down the nape.
    ctx.save();
    headShape(ctx); ctx.clip();
    for (let k = 0; k < 34; k++) spot(ctx, 112 + r() * 76, 60 + r() * 70, 1.2 + r() * 1, (r() - 0.5) * 0.5, 0.65);
    const nape = ctx.createLinearGradient(0, 70, 0, 140);
    nape.addColorStop(0, "rgba(120,114,104,0)"); nape.addColorStop(1, "rgba(120,114,104,.25)");
    ctx.fillStyle = nape; ctx.fillRect(100, 70, 100, 72);
    ctx.restore();
    return;
  }
  // The face is kept inside the head, so as it turns far round it slides out of sight at the edge.
  ctx.save();
  headShape(ctx); ctx.clip();

  // The facial disc: fine feathers radiating from each eye.
  ctx.save();
  ctx.lineCap = "round";
  for (const x of [128, 172]) {
    const ex = face(x);
    const pit = ctx.createRadialGradient(ex, 93, 6 * RING, ex, 93, 17 * RING);
    pit.addColorStop(0, "rgba(120,112,100,.35)"); pit.addColorStop(1, "rgba(120,112,100,0)");
    ctx.fillStyle = pit; ctx.beginPath(); ctx.arc(ex, 93, 17 * RING, 0, Math.PI * 2); ctx.fill();
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, r0 = 10 * RING, r1 = (16 + r() * 6) * RING;
      ctx.strokeStyle = `rgba(190,184,174,${0.25 + r() * 0.2})`; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * r0, 93 + Math.sin(a) * r0); ctx.lineTo(ex + Math.cos(a) * r1, 93 + Math.sin(a) * r1); ctx.stroke();
    }
  }
  ctx.restore();

  // The eyes: orange-yellow irises with big pupils, deep under the brows. The far eye looks
  // smaller as the head turns.
  for (const x of [128, 172]) {
    const ex = face(x), inward = x < 150 ? 1 : -1;
    const far = turn * inward < 0 ? 1 - 0.18 * Math.abs(turn) : 1;
    ctx.save();
    ctx.translate(ex, 93); ctx.scale(far * EYE, EYE); ctx.translate(-ex, -93);
    ctx.beginPath(); ctx.arc(ex, 93, 8.4, 0, Math.PI * 2); ctx.fillStyle = "#15100a"; ctx.fill();
    ctx.beginPath(); ctx.arc(ex, 93, 7.4, 0, Math.PI * 2); ctx.clip();
    if (shut) {
      ctx.fillStyle = "#e9e6e0"; ctx.fillRect(ex - 9, 84, 18, 18);
      ctx.strokeStyle = "rgba(60,52,40,.7)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ex - 6, 94); ctx.quadraticCurveTo(ex, 96, ex + 6, 94); ctx.stroke();
    } else {
      const iris = ctx.createRadialGradient(ex, 94, 1, ex, 93, 7.4);
      iris.addColorStop(0, "#ffe07a"); iris.addColorStop(0.55, "#f5b20c"); iris.addColorStop(1, "#b86e00");
      ctx.fillStyle = iris; ctx.fillRect(ex - 9, 84, 18, 18);
      // The pupils look the way the head has turned.
      ctx.fillStyle = "#050302"; ctx.beginPath(); ctx.arc(ex + turn * 1.6, 93.6, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(ex - 2.3 + turn, 90.8, 1.4, 0, Math.PI * 2); ctx.fill();
      // The brow's shadow falling across the top of the eye.
      const shade = ctx.createLinearGradient(0, 85, 0, 93);
      shade.addColorStop(0, "rgba(10,8,5,.75)"); shade.addColorStop(1, "rgba(10,8,5,0)");
      ctx.fillStyle = shade; ctx.fillRect(ex - 9, 84, 18, 10);
    }
    ctx.restore();
    // The heavy upper lid: white feathers cutting across the top of the eye, lower towards the beak.
    ctx.save();
    ctx.translate(ex, 93); ctx.scale(EYE, EYE); ctx.translate(-ex, -93);
    ctx.fillStyle = "#f3f1ec";
    ctx.beginPath();
    ctx.moveTo(ex - 11, 78); ctx.lineTo(ex + 11, 78);
    ctx.lineTo(ex + 9.5 * inward, 88.6); ctx.lineTo(ex - 9.5 * inward, 86.4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(40,32,22,.85)"; ctx.lineWidth = 1.1; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(ex - 8.2 * inward, 86.6); ctx.lineTo(ex + 8.2 * inward, 88.4); ctx.stroke();
    // Brow feathers sweeping down towards the beak.
    ctx.strokeStyle = "rgba(160,154,144,.6)"; ctx.lineWidth = 0.9;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath(); ctx.moveTo(ex - 12 * inward, 80 + k * 0.9); ctx.lineTo(ex + 6 * inward, 84.5 + k * 0.7); ctx.stroke();
    }
    ctx.restore();
  }

  // The brows meet in a sharp V above the beak, which gives the face its stern look.
  ctx.save();
  ctx.lineCap = "round";
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = `rgba(120,112,100,${0.55 - k * 0.1})`; ctx.lineWidth = 1.3 - k * 0.2;
      ctx.beginPath(); ctx.moveTo(face(150) + s * 1.5, 99 - k * 1.5); ctx.lineTo(face(150 + s * 30), 77 + k * 1.2); ctx.stroke();
    }
  }
  // The ruff: a thin darker rim round the face, sharp at the chin.
  ctx.strokeStyle = "rgba(130,122,110,.45)"; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(face(112), 74);
  ctx.quadraticCurveTo(face(106), 106, face(150), 124);
  ctx.quadraticCurveTo(face(194), 106, face(188), 74);
  ctx.stroke();
  ctx.restore();

  // A small, sharply hooked black beak, half buried in white bristles.
  const bx = face(150);
  ctx.fillStyle = "#1e1e21";
  ctx.beginPath();
  ctx.moveTo(bx - 4, 101); ctx.quadraticCurveTo(bx, 97.5, bx + 4, 101);
  ctx.lineTo(bx + 1.4, 111); ctx.quadraticCurveTo(bx, 114, bx - 1.4, 111);
  ctx.closePath(); ctx.fill();
  ctx.lineCap = "round";
  for (let k = 0; k < 34; k++) {
    const sx = bx - 9 + r() * 18, sy = 96 + r() * 6, len = 5 + r() * 7, dir = sx < bx ? -1 : 1;
    ctx.strokeStyle = `rgba(250,249,246,${0.6 + r() * 0.4})`; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + dir * 2, sy + len * 0.6, sx + dir * (1 + r() * 3), sy + len); ctx.stroke();
  }
  ctx.restore();
}

// Narrows a drawing around the owl's centre line, to keep it slim.
function slim(ctx: CanvasRenderingContext2D, k: number) {
  ctx.translate(150, 0); ctx.scale(k, 1); ctx.translate(-150, 0);
}

export function drawOwl(ctx: CanvasRenderingContext2D, pose: OwlPose) {
  const r = rng(7);
  const flying = pose === "up" || pose === "mid" || pose === "down";
  const head = HEAD[pose];
  ctx.save();
  ctx.translate(SHIFT_X, SHIFT_Y);

  // Wings, behind the body.
  if (flying) {
    const lift = pose === "up" ? 1.15 : pose === "mid" ? 0.1 : -0.5;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(150 + side * 30, 128);
      ctx.scale(-side, 1);
      ctx.rotate(lift);
      wing(ctx, rng(11));
      ctx.restore();
    }
  }

  if (!flying) {
    // The tips of the folded wings, crossing to sharp points behind the tail.
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(150, 0); ctx.scale(s, 1);
      ctx.fillStyle = "#d9d5cd"; ctx.strokeStyle = "rgba(90,84,76,.5)"; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-30, 196); ctx.lineTo(16, 252); ctx.lineTo(4, 214); ctx.closePath();
      ctx.fill(); ctx.stroke();
      for (const t of [0.35, 0.6, 0.82]) spot(ctx, -30 + 40 * t, 200 + 42 * t, 2.2, 0.85, 0.7);
      ctx.restore();
    }
  }

  // The body, a little slimmer than it is tall, lit by moonlight from the upper left.
  ctx.save();
  slim(ctx, 0.92);
  bodyPath(ctx, flying);
  const base = ctx.createRadialGradient(128, 100, 10, 150, 150, 120);
  base.addColorStop(0, "#ffffff"); base.addColorStop(0.55, "#f4f3ef"); base.addColorStop(1, "#c9c6bf");
  ctx.fillStyle = base;
  ctx.fill();
  bodyPath(ctx, flying);
  ctx.clip();
  const side = ctx.createLinearGradient(100, 0, 210, 0);
  side.addColorStop(0, "rgba(220,230,255,.18)"); side.addColorStop(0.6, "rgba(0,0,0,0)"); side.addColorStop(1, "rgba(70,66,60,.35)");
  ctx.fillStyle = side; ctx.fillRect(80, 80, 140, 170);
  feathers(ctx, r, 88, 86, 212, 236, 2200, 150);

  if (!flying) {
    // Folded wings down both sides, barred, with the long flight feathers crossing at the bottom.
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(150, 0); ctx.scale(s, 1);
      ctx.fillStyle = "rgba(214,210,202,.55)";
      ctx.beginPath();
      ctx.moveTo(46, 112);
      ctx.bezierCurveTo(66, 150, 64, 196, 30, 238);
      ctx.bezierCurveTo(30, 200, 30, 160, 26, 126);
      ctx.closePath(); ctx.fill();
      for (let row = 0; row < 11; row++) {
        const t = row / 10, y = 122 + t * 104;
        const outer = 48 + 12 * Math.sin(t * Math.PI * 0.9) - t * 14, inner = 28 + t * 4;
        for (let x = inner + 3; x < outer; x += 7) spot(ctx, x, y + (x - inner) * 0.15, 2.4 + r() * 1.4, 0.25 + t * 0.2);
      }
      ctx.restore();
    }
  }
  // Sparse spots on the belly.
  for (let k = 0; k < 18; k++) spot(ctx, 118 + r() * 64, 170 + r() * 50, 1.8 + r() * 1.2, (r() - 0.5) * 0.4, 0.6);
  // While preening, the shoulder feathers it is working on stand up a little.
  if (pose === "preen1" || pose === "preen2") {
    ctx.lineCap = "round";
    for (let k = 0; k < 40; k++) {
      const x = 176 + r() * 22, y = 118 + r() * 26, a = -Math.PI / 2 + (r() - 0.3) * 1.2, len = 6 + r() * 7;
      ctx.strokeStyle = `rgba(255,255,255,${0.6 + r() * 0.4})`; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }
  ctx.restore();

  if (flying) {
    // A barred tail fanned out below.
    ctx.fillStyle = "#efede8";
    ctx.beginPath(); ctx.moveTo(136, 214); ctx.lineTo(164, 214); ctx.lineTo(172, 238); ctx.lineTo(128, 238); ctx.closePath(); ctx.fill();
    for (const y of [222, 230]) for (let x = 134; x < 168; x += 7) spot(ctx, x, y, 2.4, 0, 0.7);
  } else {
    // Thickly feathered feet with black talons curled round the branch.
    for (const fx of [138, 162]) {
      const g = ctx.createRadialGradient(fx - 3, 224, 1, fx, 228, 10);
      g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#d9d6cf");
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(fx, 229, 10, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#0e0e10"; ctx.lineWidth = 1.8;
      for (const dx of [-6.5, -2.2, 2.2, 6.5]) {
        ctx.beginPath(); ctx.moveTo(fx + dx, 233); ctx.quadraticCurveTo(fx + dx * 1.15, 237, fx + dx * 0.8, 239.5); ctx.stroke();
      }
    }
  }

  // The head, turned, cocked or dipped to the shoulder depending on the pose.
  ctx.save();
  ctx.translate(150 + head.dx, 120 + head.dy); ctx.rotate(head.rot); ctx.translate(-150, -120);
  slim(ctx, 0.97);
  drawHead(ctx, rng(19), head.turn, head.shut, head.back);
  ctx.restore();

  ctx.restore();
}

// Makes a painting move along its own brush strokes, in the spirit of Petros Vrellis's animated
// Starry Night. The direction of the strokes is read from the painting itself (the structure
// tensor of its brightness: strokes run across the direction in which colour changes fastest).
// Thousands of short strokes, each carrying the colour of the paint where it starts, then flow
// along those directions and leave trails that slowly melt back into the painting.

import { breather } from "@/lib/breathe";

type Field = { cols: number; rows: number; cell: number; dx: Float32Array; dy: Float32Array };

/** Stroke direction at every cell of a coarse grid over the painting. */
async function strokeField(px: Uint8ClampedArray, w: number, h: number, cell: number): Promise<Field> {
  const breathe = breather();
  const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
  // Brightness, averaged into cells.
  const lum = new Float32Array(cols * rows), count = new Float32Array(cols * rows);
  for (let y = 0; y < h; y++, await breathe()) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, c = Math.floor(y / cell) * cols + Math.floor(x / cell);
    lum[c] += 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2]; count[c]++;
  }
  for (let i = 0; i < lum.length; i++) lum[i] /= count[i] || 1;
  // Structure tensor from Sobel gradients.
  const at = (x: number, y: number) => lum[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))];
  let jxx = new Float32Array(cols * rows), jyy = new Float32Array(cols * rows), jxy = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++, await breathe()) for (let x = 0; x < cols; x++) {
    const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
    const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
    const i = y * cols + x;
    jxx[i] = gx * gx; jyy[i] = gy * gy; jxy[i] = gx * gy;
  }
  // Smooth the tensor so neighbouring strokes agree and the flow follows the larger swirls.
  const blur = async (a: Float32Array) => {
    const out = new Float32Array(a.length), r = 2;
    for (let y = 0; y < rows; y++, await breathe()) for (let x = 0; x < cols; x++) {
      let s = 0, n = 0;
      for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        const yy = y + j, xx = x + k;
        if (yy >= 0 && yy < rows && xx >= 0 && xx < cols) { s += a[yy * cols + xx]; n++; }
      }
      out[y * cols + x] = s / n;
    }
    return out;
  };
  for (let pass = 0; pass < 3; pass++) { jxx = await blur(jxx); jyy = await blur(jyy); jxy = await blur(jxy); }
  const dx = new Float32Array(cols * rows), dy = new Float32Array(cols * rows);
  for (let i = 0; i < dx.length; i++) {
    // The gradient's direction, turned a quarter turn: along the stroke.
    const a = 0.5 * Math.atan2(2 * jxy[i], jxx[i] - jyy[i]) + Math.PI / 2;
    dx[i] = Math.cos(a); dy[i] = Math.sin(a);
  }
  return { cols, rows, cell, dx, dy };
}

// How much of the painting the moving strokes cover: how quickly trails melt back into the
// painting each step, how wide the strokes are, and how many there are (one per this many pixels).
const FADE = 0.038, WIDTH = 2.5, AREA_PER_STROKE = 34, MAX_STROKES = 10000;
// Around the pointer the strokes keep following the painting but move faster: the reach in CSS
// pixels (never more than this share of the painting's width), how much faster they move right
// under the pointer, and the share of new strokes that start inside the reach.
const SWIRL_RADIUS = 130, SWIRL_WIDTH_SHARE = 0.25, SWIRL_SPEED = 2.6, SWIRL_SHARE = 0.08;

const FADE_VERT = `attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = vec2(aPos.x*0.5 + 0.5, 0.5 - aPos.y*0.5); gl_Position = vec4(aPos, 0.0, 1.0); }`;
const FADE_FRAG = `precision mediump float; varying vec2 vUv; uniform sampler2D uTex; uniform float uAlpha;
void main(){ gl_FragColor = vec4(texture2D(uTex, vUv).rgb, uAlpha); }`;
const STROKE_VERT = `attribute vec2 aPos; attribute vec3 aCol; uniform vec2 uSize; varying vec3 vCol;
void main(){ vCol = aCol; gl_Position = vec4(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0, 0.0, 1.0); }`;
const STROKE_FRAG = `precision mediump float; varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 0.95); }`;

// The most dots one painting is drawn with, however large the screen.
const MAX_DOTS = 2.6e6;

/**
 * The part of the painting that covers a box of this size, scaled to it. The browser does that beside the
 * page's own work where it can.
 */
async function cover(img: HTMLImageElement, w: number, h: number, focus: [number, number]): Promise<ImageBitmap | HTMLCanvasElement> {
  const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.max(w / iw, h / ih), sw = w / k, sh = h / k;
  const sx = (iw - sw) * focus[0], sy = (ih - sh) * focus[1];
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(img, Math.round(sx), Math.round(sy), Math.round(sw), Math.round(sh), { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
  } catch {} // an older browser: the canvas below does it
  if (bitmap?.width === w && bitmap.height === h) return bitmap;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}

/** Starts building a program. The browser does that in the background; built() waits for it. */
function program(gl: WebGLRenderingContext, vert: string, frag: string) {
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  return prog;
}
async function built(gl: WebGLRenderingContext, progs: WebGLProgram[]) {
  const quick = gl.getExtension("KHR_parallel_shader_compile");
  for (const p of progs) while (quick && !gl.isContextLost() && !gl.getProgramParameter(p, quick.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 24));
  return progs.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS));
}

/**
 * Starts the moving painting on a canvas. Everything is drawn by the GPU: each step fades the
 * canvas a little back towards the painting, then draws every moving stroke in one call.
 * Getting ready happens in small steps, so scrolling stays smooth; onReady is called when the
 * painting is on the canvas (never without WebGL). Returns a stop function.
 */
export function flowPainting(canvas: HTMLCanvasElement, img: HTMLImageElement, focus: [number, number], speed: number, onReady: () => void, vivid = 1) {
  let gone = false, stop = () => {};
  startPainting(canvas, img, focus, speed, onReady, vivid, () => gone).then((s) => { if (gone) s?.(); else if (s) stop = s; }).catch(() => {}); // then the plain picture stays
  return () => { gone = true; stop(); };
}

async function startPainting(canvas: HTMLCanvasElement, img: HTMLImageElement, focus: [number, number], speed: number, onReady: () => void, vivid: number, gone: () => boolean) {
  // Weaker strokes (vivid below 1) leave more of the painting clear: fewer of them, thinner,
  // closer to the paint's own colour, and quicker to melt away.
  const gain = 1 + 0.12 * vivid, strokeWidth = WIDTH * (0.7 + 0.3 * vivid), fadeRate = FADE / (0.45 + 0.55 * vivid);
  const gl = canvas.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const fade = program(gl, FADE_VERT, FADE_FRAG), strokes = program(gl, STROKE_VERT, STROKE_FRAG);
  await img.decode().catch(() => {});
  if (!(await built(gl, [fade, strokes])) || gone()) return null;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const base = document.createElement("canvas");
  const bctx = base.getContext("2d", { willReadFrequently: true })!;

  const quad = gl.createBuffer(), lines = gl.createBuffer(), tex = gl.createTexture();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fPos = gl.getAttribLocation(fade, "aPos"), fAlpha = gl.getUniformLocation(fade, "uAlpha");
  const sPos = gl.getAttribLocation(strokes, "aPos"), sCol = gl.getAttribLocation(strokes, "aCol"), sSize = gl.getUniformLocation(strokes, "uSize");
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  let w = 0, h = 0;
  // Canvas pixels per CSS pixel, when more than one: strokes are this much wider, longer and
  // fewer per canvas pixel, so they look the same, only sharper.
  let dense = 1;
  let pixels = new Uint8ClampedArray(0);
  let field: Field = { cols: 1, rows: 1, cell: 1, dx: new Float32Array(1), dy: new Float32Array(1) };
  // Particles: position, current direction, remaining life and the paint colour they carry.
  let n = 0, x = new Float32Array(0), y = new Float32Array(0), vx = new Float32Array(0), vy = new Float32Array(0), life = new Float32Array(0);
  let col = new Float32Array(0), verts = new Float32Array(0);

  // The pointer, in window coordinates, and where it sits on this canvas (in canvas pixels).
  // Paint within `reach` of it speeds up.
  let pointerX = 0, pointerY = 0, pointerOn = false;
  let swirlX = 0, swirlY = 0, reach = 0;

  const spawn = (i: number) => {
    if (reach && Math.random() < SWIRL_SHARE) {
      // Some new strokes start near the pointer, so there is always paint there to speed up.
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * reach;
      x[i] = Math.min(w - 1, Math.max(0, swirlX + Math.cos(a) * d));
      y[i] = Math.min(h - 1, Math.max(0, swirlY + Math.sin(a) * d));
    } else { x[i] = Math.random() * w; y[i] = Math.random() * h; }
    const angle = Math.random() * Math.PI * 2;
    vx[i] = Math.cos(angle); vy[i] = Math.sin(angle);
    // Strokes live long enough to carry their paint well across the picture.
    life[i] = 70 + Math.random() * 210;
    const o = (Math.floor(y[i]) * w + Math.floor(x[i])) * 4;
    // A shade brighter than the paint underneath, so the moving strokes show over it.
    for (let k = 0; k < 3; k++) col[i * 3 + k] = Math.min(1, (pixels[o + k] * gain) / 255);
  };

  // Writes one corner of a stroke's quad: position, then the particle's colour.
  const corner = (m: number, px: number, py: number, i: number) => {
    verts[m] = px; verts[m + 1] = py; verts[m + 2] = col[i * 3]; verts[m + 3] = col[i * 3 + 1]; verts[m + 4] = col[i * 3 + 2];
    return m + 5;
  };

  const drawFade = (alpha: number) => {
    gl.useProgram(fade);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(fPos); gl.vertexAttribPointer(fPos, 2, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(sCol);
    gl.uniform1f(fAlpha, alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // Size to the box, crop the painting to cover it, and read its strokes. Large paintings get one
  // pixel per CSS pixel at most (and at most 1100 across): the paint is soft, and it keeps the work
  // small. Small ones, on phones, get up to two per CSS pixel (about 720 across at most), because a
  // phone screen has two or three pixels for each one and would show them blurred.
  // The canvas itself has the full number of dots, so the painting and the strokes are drawn sharp; only
  // the working out happens on the smaller copy.
  let turn = 0, fitted = "";
  const fit = async () => {
    // The plain picture lies in the same place. Its own size, without the slow drift it may have.
    const at = getComputedStyle(img), box = { width: parseFloat(at.width) || 1, height: parseFloat(at.height) || 1 };
    const now = `${box.width}:${box.height}:${devicePixelRatio}`;
    if (now === fitted) return; // on a phone the address bar comes and goes while scrolling; the painting stays
    fitted = now;
    const mine = ++turn;
    const long = Math.max(box.width, box.height, 1);
    const k0 = Math.min(1100 / long, Math.max(1, Math.min(window.devicePixelRatio || 1, 2, 720 / long))), k1 = Math.max(1, k0);
    const nw = Math.max(2, Math.round(box.width * k0)), nh = Math.max(2, Math.round(box.height * k0));
    base.width = nw; base.height = nh;
    // As many dots as the screen has, up to two for each CSS pixel, and not many more than the scan has.
    const scan = Math.min(img.naturalWidth / box.width, img.naturalHeight / box.height);
    const dots = Math.max(k0, Math.min(window.devicePixelRatio || 1, 2, scan * 1.4, Math.sqrt(MAX_DOTS / (box.width * box.height))));
    const cw = Math.ceil(box.width * dots - 0.01), ch = Math.ceil(box.height * dots - 0.01);
    const small = await cover(img, nw, nh, focus), full = await cover(img, cw, ch, focus);
    bctx.drawImage(small, 0, 0);
    const px = bctx.getImageData(0, 0, nw, nh).data, found = await strokeField(px, nw, nh, Math.round(4 * k1));
    if (mine !== turn || gone()) return; // the window has changed again in the meantime
    // From here on everything happens at once, so the canvas never shows half a painting.
    dense = k1; w = nw; h = nh; pixels = px; field = found;
    canvas.width = cw; canvas.height = ch;
    // Exactly as large as its dots are on screen: stretched by even half a dot it would be soft.
    canvas.style.width = `${cw / dots}px`; canvas.style.height = `${ch / dots}px`;
    gl.viewport(0, 0, cw, ch);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, full);
    for (const copy of [small, full]) if ("close" in copy) copy.close();
    drawFade(1);
    n = Math.min(MAX_STROKES, Math.round(((w * h) / (AREA_PER_STROKE * dense * dense)) * Math.min(1, 0.4 + 0.6 * vivid)));
    x = new Float32Array(n); y = new Float32Array(n); vx = new Float32Array(n); vy = new Float32Array(n); life = new Float32Array(n);
    col = new Float32Array(n * 3); verts = new Float32Array(n * 6 * 5);
    gl.bindBuffer(gl.ARRAY_BUFFER, lines);
    gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < n; i++) { spawn(i); life[i] *= Math.random(); }
  };
  await fit();
  if (gone()) return null;

  let visible = true, raf = 0, ready = false, last = 0;
  const step = () => {
    // Old trails melt back into the painting.
    drawFade(fadeRate);
    // Find the pointer on this canvas. Read every step, because scrolling moves the painting
    // under a resting pointer.
    reach = 0;
    if (pointerOn) {
      const box = canvas.getBoundingClientRect();
      if (box.width && pointerX >= box.left && pointerX <= box.right && pointerY >= box.top && pointerY <= box.bottom) {
        const scale = w / box.width;
        swirlX = (pointerX - box.left) * scale; swirlY = (pointerY - box.top) * (h / box.height);
        reach = Math.min(SWIRL_RADIUS, box.width * SWIRL_WIDTH_SHARE) * scale;
      }
    }
    // Move every stroke along the paint and lay it down as a thin quad from where it was.
    const v0 = 0.82 * speed * dense, half = (strokeWidth * dense) / 2;
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (--life[i] <= 0) { spawn(i); continue; }
      const c = Math.min(field.rows - 1, Math.floor(y[i] / field.cell)) * field.cols + Math.min(field.cols - 1, Math.floor(x[i] / field.cell));
      let fx = field.dx[c], fy = field.dy[c], v = v0;
      const turn = 0.3, wide = half;
      // Strokes have no arrow on them; keep going the way this particle was already going.
      if (fx * vx[i] + fy * vy[i] < 0) { fx = -fx; fy = -fy; }
      if (reach) {
        const ox = x[i] - swirlX, oy = y[i] - swirlY, d = Math.hypot(ox, oy);
        if (d < reach) {
          // Near the pointer the strokes keep their direction and just move faster. The boost
          // eases out smoothly towards the edge, so there is no visible ring.
          const k = 1 - d / reach, s = k * k * (3 - 2 * k);
          v = v0 * (1 + SWIRL_SPEED * s);
        }
      }
      vx[i] = vx[i] * (1 - turn) + fx * turn; vy[i] = vy[i] * (1 - turn) + fy * turn;
      const nx = x[i] + vx[i] * v, ny = y[i] + vy[i] * v;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) { spawn(i); continue; }
      // A quad from where it was to where it is, reaching half a width past both ends like a
      // round brush tip, so successive steps overlap into one continuous stroke.
      const len = Math.hypot(nx - x[i], ny - y[i]) || 1;
      const ux = (nx - x[i]) / len * wide, uy = (ny - y[i]) / len * wide, ox = -uy, oy = ux;
      const ax = x[i] - ux, ay = y[i] - uy, bx = nx + ux, by = ny + uy;
      m = corner(m, ax + ox, ay + oy, i); m = corner(m, ax - ox, ay - oy, i); m = corner(m, bx + ox, by + oy, i);
      m = corner(m, bx + ox, by + oy, i); m = corner(m, ax - ox, ay - oy, i); m = corner(m, bx - ox, by - oy, i);
      x[i] = nx; y[i] = ny;
    }
    gl.useProgram(strokes);
    gl.uniform2f(sSize, w, h);
    gl.bindBuffer(gl.ARRAY_BUFFER, lines);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts.subarray(0, m));
    gl.enableVertexAttribArray(sPos); gl.vertexAttribPointer(sPos, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(sCol); gl.vertexAttribPointer(sCol, 3, gl.FLOAT, false, 20, 8);
    gl.drawArrays(gl.TRIANGLES, 0, m / 5);
    if (!ready) { ready = true; onReady(); }
  };
  const frame = (ms: number) => {
    // 30 steps a second is plenty for slow paint.
    if (visible && ms - last > 31) { step(); last = ms; }
    raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  io.observe(canvas);
  if (reduced) onReady(); else raf = requestAnimationFrame(frame);

  let t: ReturnType<typeof setTimeout>;
  const onResize = () => { clearTimeout(t); t = setTimeout(fit, 200); };
  window.addEventListener("resize", onResize);

  // Follow the pointer on the window, not the canvas, because text can lie over a painting.
  // A finger only counts while it is down; a mouse counts until it leaves the page.
  const onPoint = (e: PointerEvent) => { pointerX = e.clientX; pointerY = e.clientY; pointerOn = true; };
  const onLift = (e: PointerEvent) => { if (e.pointerType !== "mouse") pointerOn = false; };
  const onLeave = () => { pointerOn = false; };
  const root = document.documentElement;
  if (!reduced) {
    window.addEventListener("pointermove", onPoint, { passive: true });
    window.addEventListener("pointerdown", onPoint, { passive: true });
    window.addEventListener("pointerup", onLift);
    window.addEventListener("pointercancel", onLift);
    root.addEventListener("pointerleave", onLeave);
  }
  return () => {
    cancelAnimationFrame(raf); io.disconnect(); clearTimeout(t); window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onPoint); window.removeEventListener("pointerdown", onPoint);
    window.removeEventListener("pointerup", onLift); window.removeEventListener("pointercancel", onLift);
    root.removeEventListener("pointerleave", onLeave);
  };
}

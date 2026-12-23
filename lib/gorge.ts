import { breather } from "@/lib/breathe";
import { LAND_FRAG, RINGS, WATER_FRAG } from "@/lib/engraving";

/**
 * The Marble Rocks at Bhedaghat, where the Narmada runs between white marble cliffs just outside
 * Jabalpur, at night.
 *
 * The cliffs are a real photograph. A small map next to it says how far away every point of the photo
 * is, so the picture becomes a real space: the camera can move in it, near rock slides past far rock,
 * and you see it again in the water. lib/engraving.ts is how it all looks, and lib/river.ts where it
 * stands on the page. Everything is drawn with WebGL 2 in the same canvas as the night sky.
 *
 * One unit is one metre. The water is at height 0, and the camera looks down the river.
 *
 * The files in public/gorge: the rocks cut out of the photo, in two sizes; what is hidden behind near
 * edges (-behind); and the distances (.bin).
 */

/** The photo: its focal length, the height of the horizon in it from the top, and its height, all in widths of the photo. */
export const PHOTO = { name: "end", focal: 0.68468, horizon: 0.51404, tall: 0.60078 };
/** The camera of the photo was this high above the water, in metres. The map is made for it. */
export const EYE = 1.6;

/** Everything about one moment. */
export type GorgeView = {
  /** Size of the canvas in its own pixels. */
  W: number; H: number;
  /** Focal length, the middle of the picture and the horizon (measured from the bottom), in canvas pixels. */
  focal: number; midX: number; horizon: number;
  /** Where the camera is: sideways, height above the water, how far into the gorge. */
  cam: [number, number, number];
  time: number;
  /** The Moon, in canvas pixels from the bottom left, and how much of it shows. */
  moon: { x: number; y: number; on: number };
  /** Rings on the water: x, z, age in seconds, strength; four numbers for each. */
  rings: Float32Array;
  /** How much of the rock and of the water shows, from 0 to 1. */
  show: number; wet: number;
  /** How near the end of the page is (0 to 1), the pointer (0 to 1 from the bottom left), and the pixels of the canvas in one CSS pixel. */
  near: number; point: [number, number]; dpr: number;
};

// The map holds ln(1 / metres) between these two values.
const LO = Math.log(0.0028), HI = Math.log(0.16), SPAN = HI - LO;
const CELL = 5; // points of the map between two corners of the sheet
const JUMP = 0.1 / SPAN; // a bigger step than this between neighbours is an edge, not a slope

const LAND_VERT = `#version 300 es
layout(location = 0) in vec2 aUv; layout(location = 1) in float aNear; layout(location = 2) in vec4 aLook; // place in the photo | 0..1 for ln(1 / metres) | normal, which sheet
uniform vec4 uView; uniform vec3 uCam; uniform float uFlip; uniform vec3 uPhoto;
out vec2 vUv; out float vNear; out vec3 vP; out vec3 vNormal; flat out float vHidden;
void main(){
  float z = exp(-(${LO.toFixed(6)} + aNear*${SPAN.toFixed(6)}));
  vec3 p = vec3((aUv.x - 0.5)*z/uPhoto.x, ${EYE} - (aUv.y - uPhoto.y)*z/uPhoto.x, z);
  vP = p; vUv = vec2(aUv.x, aUv.y/uPhoto.z); vNear = aNear; vNormal = aLook.xyz; vHidden = aLook.w;
  vec3 d = vec3(p.x, p.y*uFlip, p.z) - uCam;
  gl_Position = vec4(d.x*uView.x + d.z*uView.z, d.y*uView.y + d.z*uView.w, 0.0, d.z);
}`;

const FULL_VERT = `#version 300 es
layout(location = 0) in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// The sky, upside down, behind the upside-down rocks.
const UNDER_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSky; uniform vec2 uSize; out vec4 outCol;
void main(){ vec2 uv = gl_FragCoord.xy/uSize; outCol = vec4(texture(uSky, vec2(uv.x, 1.0 - uv.y)).rgb, 1.0); }`;

type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

/** Starts building programs. The browser does that in the background, and `ready` waits for it without holding up the page. */
function build(gl: WebGL2RenderingContext, sources: [vert: string, frag: string][]) {
  const quick = gl.getExtension("KHR_parallel_shader_compile"), shaders: WebGLShader[] = [];
  const made = sources.map((pair) => {
    const p = gl.createProgram()!;
    pair.forEach((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); shaders.push(s); });
    gl.linkProgram(p);
    return p;
  });
  const ready = async (): Promise<Program[]> => {
    for (const p of made) while (quick && !gl.isContextLost() && !gl.getProgramParameter(p, quick.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 24));
    return made.map((p) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`A program of the gorge does not work here. ${shaders.map((s) => gl.getShaderInfoLog(s)).filter(Boolean).join(" ")}`);
      const u: Program["u"] = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name); }
      return { p, u };
    });
  };
  return ready();
}

/** The map file: sizes, then each row as small differences, packed with gzip. 0 means there is nothing. */
async function readMap(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  }
  const [w, h, w2, h2] = new Uint16Array(bytes.buffer, 0, 4);
  let at = 8;
  const plane = (pw: number, ph: number) => {
    const n = pw * ph, v = new Uint16Array(n), low = bytes.subarray(at, at + n), high = bytes.subarray(at + n, at + 2 * n);
    at += 2 * n;
    for (let i = 0; i < n; i++) {
      const z = low[i] | (high[i] << 8), d = (z >> 1) ^ -(z & 1);
      v[i] = (i % pw ? v[i - 1] : i ? v[i - pw] : 0) + d;
    }
    return v;
  };
  return { w, h, near: plane(w, h), w2, h2, hidden: plane(w2, h2) };
}
type Map2 = Awaited<ReturnType<typeof readMap>>;
const metres = (v: number) => Math.exp(-(LO + v * SPAN)); // from 0..1 in the map to a distance

/** Turns the map into two sheets of small triangles: the rock you see, and the rock that goes on behind near edges. */
async function buildSheets(map: Map2) {
  const breathe = breather(); // this takes a tenth of a second
  const { w, h, near, w2, h2, hidden } = map;
  const nx = Math.floor((w - 1) / CELL) + 1, ny = Math.floor((h - 1) / CELL) + 1;
  const front = new Float32Array(nx * ny), back = new Float32Array(nx * ny), edge = new Uint8Array(nx * ny), any = new Uint8Array(nx * ny);
  const read = (x: number, y: number) => { const v = near[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]; return v ? (v - 1) / 4094 : -1; };
  const readHidden = (x: number, y: number) => { const v = hidden[Math.min(h2 - 1, y >> 1) * w2 + Math.min(w2 - 1, x >> 1)]; return v ? (v - 1) / 4094 : -1; };
  for (let j = 0; j < ny; j++, await breathe()) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = i * CELL, y = j * CELL;
    let min = 9, max = -1;
    for (let b = -CELL; b <= CELL; b += 1) for (let a = -CELL; a <= CELL; a += 1) { const v = read(x + a, y + b); if (v >= 0) { if (v < min) min = v; if (v > max) max = v; } }
    if (max < 0) continue;
    any[k] = 1;
    const mid = read(x, y);
    if (max - min < JUMP && mid >= 0) { front[k] = back[k] = mid; } else {
      // At an edge the front sheet takes the near side and the back sheet the far side.
      let ns = 0, nn = 0, fs = 0, fn = 0;
      for (let b = -CELL; b <= CELL; b += 1) for (let a = -CELL; a <= CELL; a += 1) { const v = read(x + a, y + b); if (v < 0) continue; if (v > max - JUMP * 0.7) { ns += v; nn++; } if (v < min + JUMP * 0.7) { fs += v; fn++; } }
      front[k] = mid >= 0 && mid > max - JUMP * 0.7 ? mid : ns / nn; back[k] = mid >= 0 && mid < min + JUMP * 0.7 ? mid : fs / fn;
      if (max - min >= JUMP) edge[k] = 1;
    }
    const u = readHidden(x, y);
    if (u >= 0 && u < back[k] - JUMP * 0.3) { back[k] = u; edge[k] = 1; }
  }
  // Which way the rock faces, from a smoothed map: both sheets use the same, so the light has no steps in it.
  let soft = Float32Array.from(front, (v, k) => (any[k] ? v : 0)), have = Float32Array.from(any);
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const a = new Float32Array(soft.length), b = new Float32Array(soft.length);
    for (let j = 0; j < ny; j++, await breathe()) for (let i = 0; i < nx; i++) for (let q = -2; q <= 2; q++) {
      const x = i + q * dx, y = j + q * dy; if (x < 0 || y < 0 || x >= nx || y >= ny) continue;
      a[j * nx + i] += soft[y * nx + x]; b[j * nx + i] += have[y * nx + x];
    }
    soft = a; have = b;
  }
  for (let k = 0; k < soft.length; k++) soft[k] = have[k] ? soft[k] / have[k] : 0;
  // Every corner twice: once on the front sheet, once on the back one.
  const place = (v: number, i: number, j: number) => { const z = metres(v); return [((i * CELL) / w - 0.5) * z / PHOTO.focal, EYE - ((j * CELL) / w - PHOTO.horizon) * z / PHOTO.focal, z]; };
  const data = new ArrayBuffer(nx * ny * 2 * 16), f32 = new Float32Array(data), i8 = new Int8Array(data);
  for (let s = 0; s < 2; s++) {
    const z = s ? back : front;
    for (let j = 0; j < ny; j++, await breathe()) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, o = s * nx * ny + k;
      f32[o * 4] = (i * CELL) / w; f32[o * 4 + 1] = (j * CELL) / w; f32[o * 4 + 2] = z[k];
      const at = (x: number, y: number) => { const a = Math.min(ny - 1, Math.max(0, y)) * nx + Math.min(nx - 1, Math.max(0, x)), q = have[a] ? a : k; return place(soft[q], q % nx, Math.floor(q / nx)); };
      const L = at(i - 1, j), R = at(i + 1, j), U = at(i, j - 1), B = at(i, j + 1);
      const e = [R[0] - L[0], R[1] - L[1], R[2] - L[2]], g = [U[0] - B[0], U[1] - B[1], U[2] - B[2]];
      let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
      const q = Math.hypot(n[0], n[1], n[2]);
      n = q > 1e-9 ? n.map((c) => -c / q) : [0, 0, -1]; // the side the photo saw
      i8[o * 16 + 12] = n[0] * 127; i8[o * 16 + 13] = n[1] * 127; i8[o * 16 + 14] = n[2] * 127; i8[o * 16 + 15] = s;
    }
  }
  // The triangles, far ones first, so nearer rock is painted over farther rock: count how many cells
  // there are at each distance, then put every cell in its place.
  await breathe();
  const STEPS = 4096, cell: number[] = [], far: number[] = [], start = new Uint32Array(STEPS + 1);
  const put = (k: number, v: number) => { const step = Math.min(STEPS - 1, Math.max(0, Math.floor(v * STEPS))); cell.push(k); far.push(step); start[step + 1]++; };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i, a = k + 1, b = k + nx, c = b + 1;
    if (!any[k] || !any[a] || !any[b] || !any[c]) continue;
    put(k, Math.max(front[k], front[a], front[b], front[c]));
    if (edge[k] || edge[a] || edge[b] || edge[c]) put(nx * ny + k, Math.min(back[k], back[a], back[b], back[c]));
  }
  for (let i = 0; i < STEPS; i++) start[i + 1] += start[i];
  const index = new Uint32Array(cell.length * 6);
  for (let n = 0; n < cell.length; n++) {
    const k = cell[n], o = start[far[n]]++ * 6;
    index[o] = k; index[o + 1] = k + nx; index[o + 2] = k + 1; index[o + 3] = k + 1; index[o + 4] = k + nx; index[o + 5] = k + nx + 1;
  }
  await breathe();
  return { data, index };
}

export type LoadedGorge = {
  /** How far away the rock is at a place in the photo (both in widths of the photo), or null for sky and water. */
  distance: (u: number, v: number) => number | null;
  /** @internal */ vao: WebGLVertexArrayObject; count: number; rock: WebGLTexture; behind: WebGLTexture; map: WebGLTexture;
};

export function openGorge(gl: WebGL2RenderingContext) {
  let land: Program | undefined, water: Program | undefined, under: Program | undefined;
  const built = build(gl, [[LAND_VERT, LAND_FRAG], [FULL_VERT, WATER_FRAG], [FULL_VERT, UNDER_FRAG]]).then((all) => { [land, water, under] = all; });
  built.catch(() => {}); // load() tells about it

  const quad = gl.createVertexArray()!; // one big triangle that covers the picture
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const texture = (min: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const picture = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  };

  async function load(small: boolean): Promise<LoadedGorge> {
    const at = `/gorge/${PHOTO.name}`;
    const [map, rockPic, behindPic] = await Promise.all([readMap(`${at}.bin`), picture(`${at}-${small ? 1280 : 2560}.webp`), picture(`${at}-behind.webp`), built]);
    const { data, index } = await buildSheets(map);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const attr = (a: number, size: number, type: number, offset: number) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, type, false, 16, offset); };
    attr(0, 2, gl.FLOAT, 0); attr(1, 1, gl.FLOAT, 8); attr(2, 4, gl.BYTE, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const upload = (pic: ImageBitmap) => {
      const t = texture(gl.LINEAR_MIPMAP_LINEAR);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pic);
      gl.generateMipmap(gl.TEXTURE_2D); pic.close();
      return t;
    };
    const rock = upload(rockPic), behind = upload(behindPic), mapTex = texture(gl.LINEAR);
    const v = new Float32Array(map.near.length);
    for (let i = 0; i < v.length; i++) v[i] = map.near[i] ? (map.near[i] - 1) / 4094 : -1;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, map.w, map.h, 0, gl.RED, gl.FLOAT, v);
    return {
      vao, count: index.length, rock, behind, map: mapTex,
      distance: (u, y) => { const px = Math.round(u * map.w), py = Math.round(y * map.w); if (px < 0 || py < 0 || px >= map.w || py >= map.h) return null; const n = map.near[py * map.w + px]; return n ? metres((n - 1) / 4094) : null; },
    };
  }

  // Two pictures that are drawn first: the sky above the horizon, and the whole scene upside down.
  const target = () => ({ tex: texture(gl.LINEAR_MIPMAP_LINEAR), fbo: gl.createFramebuffer()!, w: 0, h: 0 });
  const skyPic = target(), underPic = target();
  const fit = (t: typeof skyPic, w: number, h: number) => {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (t.w === w && t.h === h) return;
    t.w = w; t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  };
  const HALF = 0.5; // both are half the size of the canvas

  /** Draws the sky above the horizon into a small picture: paint gets its size in pixels and the scale. */
  function sky(W: number, up: number, paint: (w: number, h: number, scale: number) => void) {
    fit(skyPic, W * HALF, up * HALF);
    gl.bindFramebuffer(gl.FRAMEBUFFER, skyPic.fbo);
    paint(skyPic.w, skyPic.h, HALF);
    gl.bindTexture(gl.TEXTURE_2D, skyPic.tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function paintLand(g: LoadedGorge, v: GorgeView, W: number, H: number, focal: number, midX: number, horizon: number, flip: number) {
    const { p, u } = land!;
    gl.useProgram(p);
    gl.uniform4f(u.uView, (2 * focal) / W, (2 * focal) / H, (2 * midX) / W - 1, (2 * horizon) / H - 1);
    gl.uniform3fv(u.uCam, v.cam); gl.uniform1f(u.uFlip, flip);
    gl.uniform3f(u.uPhoto, PHOTO.focal, PHOTO.horizon, PHOTO.tall);
    gl.uniform1f(u.uTime, v.time); gl.uniform1f(u.uShow, v.show); gl.uniform1f(u.uFine, flip > 0 ? 1 : 0);
    gl.uniform1f(u.uNear, v.near); gl.uniform2fv(u.uPoint, v.point); gl.uniform1f(u.uDpr, v.dpr * (flip > 0 ? 1 : HALF)); gl.uniform2f(u.uCanvas, W, H);
    gl.uniform3f(u.uGlow, v.moon.x / v.W, (horizon + flip * (v.moon.y - v.horizon) * (H / v.H)) / H, v.moon.on);
    [g.rock, g.behind, g.map].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(u.uRock, 0); gl.uniform1i(u.uBehind, 1); gl.uniform1i(u.uMap, 2);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(g.vao);
    gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }

  /** The rocks and the sky upside down, for the water, down to `deep` pixels under the horizon. Call it before anything is drawn on the canvas itself. */
  function mirror(g: LoadedGorge | null, v: GorgeView, deep: number) {
    fit(underPic, v.W * HALF, deep * HALF);
    gl.bindFramebuffer(gl.FRAMEBUFFER, underPic.fbo);
    gl.viewport(0, 0, underPic.w, underPic.h);
    gl.disable(gl.BLEND);
    gl.useProgram(under!.p);
    gl.bindTexture(gl.TEXTURE_2D, skyPic.tex);
    gl.uniform1i(under!.u.uSky, 0); gl.uniform2f(under!.u.uSize, underPic.w, underPic.h);
    gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    if (g && v.show > 0.004) paintLand(g, v, underPic.w, underPic.h, v.focal * HALF, v.midX * HALF, underPic.h, -1);
    gl.bindTexture(gl.TEXTURE_2D, underPic.tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The water and the rock, over whatever sky is on the canvas. */
  function draw(g: LoadedGorge | null, v: GorgeView, deep: number, wet = true) {
    gl.viewport(0, 0, v.W, v.H);
    gl.enable(gl.BLEND);
    const { p, u } = water!;
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, underPic.tex);
    gl.uniform1i(u.uUnder, 0); gl.uniform1f(u.uDeep, deep);
    gl.uniform2f(u.uSize, v.W, v.H); gl.uniform1f(u.uFocal, v.focal); gl.uniform2f(u.uMid, v.midX, v.horizon);
    gl.uniform3fv(u.uCam, v.cam); gl.uniform1f(u.uTime, v.time);
    const mx = (v.moon.x - v.midX) / v.focal, my = (v.moon.y - v.horizon) / v.focal, far = Math.hypot(mx, my, 1);
    gl.uniform4f(u.uMoon, mx / far, my / far, 1 / far, v.moon.on); gl.uniform1f(u.uWet, v.wet);
    gl.uniform4fv(u.uRings, v.rings);
    gl.uniform1f(u.uNear, v.near); gl.uniform2fv(u.uPoint, v.point); gl.uniform1f(u.uDpr, v.dpr);
    if (wet) { gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
    if (g && v.show > 0.004) paintLand(g, v, v.W, v.H, v.focal, v.midX, v.horizon, 1);
  }

  return { load, sky, mirror, draw, /** Can it draw already? */ open: () => !!land };
}
export const MAX_RINGS = RINGS;

/**
 * The end of the home page by day: Edward Lear's oil painting of the Marble Rocks (1882), dim behind
 * the last words. It is drawn on the same canvas as the sky, rises a little slower than the page and
 * dissolves upwards into the night, and its paint runs along the brush strokes. Which way the paint
 * runs is in a small map (public/gorge/lear-flow.png).
 *
 * The painting is a tall one. So that a wide window can show more of it than a strip, both cliffs
 * were continued to the sides with pieces of themselves (that is how public/gorge/lear-*.webp are).
 *
 * All places here are in CSS pixels from the top left of the window.
 */
const SHAPE = 1.604; // the painting's height, in widths of the painting
const SIDE = 0.3; // how far the cliffs go on at each side, in widths of the painting
const DOWN = 0.855; // the files end here, in heights of the painting
const LOW = 0.835; // and the page ends here: just above some monkeys, which look like ghosts when they are this dim
const RISE = 0.75; // how fast it rises, compared with the page
const FADE = 0.45; // how much of the strip that shows dissolves into the night

const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;
const FRAG = `precision highp float;
uniform vec4 uBox; uniform float uStrip; uniform vec2 uSize; uniform float uShow; // the painting: left, lower end, width, height | height of the strip | the canvas
uniform sampler2D uPic; uniform sampler2D uFlow; uniform float uTime; uniform vec3 uPointer; uniform float uEdge;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
vec2 file(vec2 at){ return clamp(vec2((at.x + ${SIDE})/${(1 + 2 * SIDE).toFixed(1)}, at.y/${DOWN}), 0.001, 0.999); }
void main(){
  vec2 px = gl_FragCoord.xy, at = vec2((px.x - uBox.x)/uBox.z, ${LOW} - (px.y - uBox.y)/uBox.w); // the place in the painting
  float up = (px.y - uBox.y)/uStrip, show = uShow*(1.0 - smoothstep(${(1 - FADE).toFixed(2)}, 1.0, up));
  if (show < 0.002) discard;
  vec4 f = texture2D(uFlow, file(at)); vec2 way = (f.rg*255.0 - 128.0)/127.0; float water = f.b;
  vec2 to = (px - uPointer.xy)/uSize.x; float near = uPointer.z*exp(-dot(to, to)*90.0);
  // Two copies of the painting slide along the strokes, one after the other, and each fades out before it starts again.
  float t = uTime*0.30 + noise(at*vec2(16.0, 26.0))*1.7 + near*0.6, a = fract(t), b = fract(t + 0.5);
  vec2 slide = way*vec2(1.0, ${(1 / SHAPE).toFixed(4)})*0.0140*(1.0 + 1.1*near);
  // The river: the reflections sway, wider and slower towards you.
  float deep = clamp((at.y - 0.79)/0.21, 0.0, 1.0), rows = at.y*${SHAPE};
  float wave = sin(rows*mix(170.0, 62.0, deep) - uTime*1.1 + 5.0*noise(vec2(at.x*5.0, rows*22.0 - uTime*0.25)))*(0.35 + 0.9*noise(vec2(at.x*3.0 + uTime*0.05, rows*9.0)));
  vec2 sway = water*vec2(wave*mix(0.0010, 0.0030, deep)*(1.0 + near), 0.0);
  vec3 c = mix(texture2D(uPic, file(at + sway - slide*(a - 0.5))).rgb, texture2D(uPic, file(at + sway - slide*(b - 0.5))).rgb, abs(2.0*a - 1.0));
  c *= 1.0 + water*0.07*wave*deep;
  // As dim as a picture seen by moonlight, so the words in front of it stay easy to read.
  c = pow(c, vec3(1.25))*vec3(0.90, 0.95, 1.10)*mix(0.62, 0.46, smoothstep(0.0, 0.70, up))*(1.0 + 0.22*near);
  float x = px.x/uSize.x;
  c *= mix(0.80, 1.0, smoothstep(0.08, 0.46, abs(x - 0.44))); // a little darker behind the words
  c *= mix(1.0 - uEdge, 1.0, smoothstep(0.0, 0.16, min(x, 1.0 - x))); // and at the edges of a wide window
  gl_FragColor = vec4(c*show, show);
}`;

/** calm: nothing moves by itself. ready: called when the painting has arrived. failed: called when it cannot be drawn. */
export function openLear(gl: WebGLRenderingContext, calm: boolean, ready: () => void, failed: () => void) {
  const last = document.querySelector<HTMLElement>(".river-end");
  if (!last) return null;
  let w = 1, h = 1, dpr = 1, gone = false, asked = false, there = false, shown = 0, seen = false;
  let wide = 1, tall = 1, strip = 1, left = 0, low = 0; // the painting's size, the strip of it that shows, its left edge, its lower end
  const at = { x: 0, y: 0, on: 0 };

  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p); // the browser does that in the background; load() waits for it
  const corners = gl.createBuffer(), u: Record<string, WebGLUniformLocation | null> = {}, pics: WebGLTexture[] = [];
  gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  let aPos = 0;

  const picture = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  };
  const upload = (pic: ImageBitmap, large: boolean) => {
    const t = gl.createTexture()!, soft = large && "texStorage2D" in gl; // WebGL 1 cannot make smaller copies of a picture of this shape
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, soft ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); pic.close();
    if (soft) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  /** The files are fetched when you come near the end of the page. */
  const load = async () => {
    const [pic, flow] = await Promise.all([picture(`/gorge/lear-${wide * dpr > 760 ? 2048 : 1120}.webp`), picture("/gorge/lear-flow.png")]);
    const quick = gl.getExtension("KHR_parallel_shader_compile");
    while (quick && !gone && !gl.isContextLost() && !gl.getProgramParameter(p, quick.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 24));
    if (gone || gl.isContextLost()) return;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("Its program does not work here.");
    for (const n of ["uBox", "uStrip", "uSize", "uShow", "uPic", "uFlow", "uTime", "uPointer", "uEdge"]) u[n] = gl.getUniformLocation(p, n);
    aPos = gl.getAttribLocation(p, "aPos");
    pics.push(upload(pic, true), upload(flow, false));
    there = true; ready();
  };

  const resize = (width: number, height: number, ratio: number) => {
    w = width; h = height; dpr = ratio;
    // As wide as the window on a phone; smaller in a wide window, so that more of the gorge can be seen.
    wide = Math.max(0.64 * w, Math.min(w, 1.1 * h)); tall = wide * SHAPE;
    strip = Math.min(1.6 * h, LOW * tall); left = (w - wide) * 0.48;
  };
  /** Works out this moment. Returns null when the painting is not on screen. */
  const step = (dt: number, pointer: { x: number; y: number; on: boolean }) => {
    seen = false;
    if (gone) return null;
    const below = Math.max(0, last.getBoundingClientRect().bottom - h);
    if (below < h * 3.5 && !asked) {
      asked = true;
      load().catch((e) => { if (gone) return; console.warn("The painting could not be loaded. " + e); gone = true; failed(); });
    }
    low = h + below * RISE;
    if (!there || low - strip > h) return null;
    seen = true;
    shown = calm ? 1 : Math.min(1, shown + dt / 60);
    at.on += ((pointer.on ? 1 : 0) - at.on) * (1 - Math.pow(0.9, dt));
    if (pointer.on) { at.x = pointer.x; at.y = pointer.y; }
    // From this height down nothing of the sky can be seen any more.
    return { solid: shown < 1 ? h : low - strip * (1 - FADE) };
  };
  const draw = (ms: number) => {
    if (!seen) return;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, foot = H - low * dpr, from = Math.max(0, Math.floor(foot)), to = Math.min(H, Math.ceil(foot + strip * dpr));
    gl.viewport(0, 0, W, H); gl.useProgram(p); gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, from, W, Math.max(0, to - from));
    pics.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uPic, 0); gl.uniform1i(u.uFlow, 1); gl.uniform1f(u.uTime, ms / 1000); gl.uniform1f(u.uShow, shown);
    gl.uniform4f(u.uBox, left * dpr, foot, wide * dpr, tall * dpr); gl.uniform1f(u.uStrip, strip * dpr); gl.uniform2f(u.uSize, W, H);
    gl.uniform3f(u.uPointer, at.x * dpr, H - at.y * dpr, at.on); gl.uniform1f(u.uEdge, wide < w ? 0.25 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(aPos); gl.disable(gl.SCISSOR_TEST);
  };
  return {
    resize, step, draw,
    /** How much of the sky the painting hides at this height of the window, 0 to 1. Things in the sky set behind it. */
    covers: (y: number) => { const t = seen ? Math.min(1, Math.max(0, (y - low + strip) / (strip * FADE * 0.4))) : 0; return shown * t * t * (3 - 2 * t); },
    stop: () => { gone = true; },
  };
}

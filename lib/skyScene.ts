/**
 * What the backgrounds of the blog share (lib/blogSky.ts and the scenes it shows): what a scene is, the
 * small noise that all shapes are made of, and how a shader is started.
 */

type Vec = [number, number, number];
/** The sky at this moment: the window, the camera, and what the visitor does. */
export type SkyNow = {
  ms: number; dt: number; // time, and how many sixtieths of a second since the last picture
  w: number; h: number; dpr: number;
  s: number; ox: number; oy: number; look: [Vec, Vec, Vec]; ct: number; st: number; lat: [number, number];
  horizon: number; // how far down the window the horizon is, in its middle
  scroll: number; // how far down the page, 0 to 1
  y: number; // and in pixels
  hand: { x: number; y: number; on: boolean };
  star: number; // the star the pointer is at, or -1
  moon: { x: number; y: number; on: number };
};
export type Scene = {
  draw: (now: SkyNow, share: number, calm: boolean) => void;
  /** Is this place hidden behind something that stands in front of the sky? */
  covers?: (x: number, y: number) => boolean;
  /** Can this place be clicked? */
  over?: (x: number, y: number) => boolean;
  /** A click or a tap. star: the star that is there, or -1. */
  press?: (x: number, y: number, now: { ms: number; star: number }) => void;
};
// Small noise that is always the same for the same place.
export const NOISE = `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
float ridged(vec2 p){ float s = 0.0, a = 0.55; for (int i = 0; i < 5; i++){ float n = 1.0 - abs(2.0*noise(p) - 1.0); s += a*n*n; p *= 2.1; a *= 0.45; } return s; }`;

export const ALL = "attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }"; // the whole window

export function program(gl: WebGLRenderingContext, vert: string, frag: string) {
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
    if (process.env.NODE_ENV === "development" && !gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
  }
  gl.linkProgram(prog);
  const at = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(prog, name)); return at.get(name)!; };
  return { prog, u, a: (name: string) => gl.getAttribLocation(prog, name) };
}

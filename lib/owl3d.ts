/* Draws the 3D owl: about 4,300 feathers, each a small curved blade with its own markings, lit by the
   Moon from the upper left with real shadows, and by the blue of the night sky. The feathers come
   from public/owl.bin (made by scripts/build-owl.mjs). A pose says how the owl holds itself; what it
   does and when is decided in lib/owlRunner.ts. Plain WebGL 2, no library. */

export type OwlPose = {
  yaw: number; pitch: number; roll: number; // the whole bird, in radians; yaw turns it to its left (the picture's right)
  headYaw: number; headPitch: number; headRoll: number; // the head, on top of that
  fold: number; // wings: 1 folded, 0 open
  flap: number; // open wings: swung back (-) or forward (+) round the shoulder
  raise: number; // open wings: tips up (+)
  lag: number; // how far the wing tips trail behind the stroke
  twist: number; // front edge of the wing down (+)
  fan: number; // tail: 0 closed, 1 spread
  tail: number; // tail swung forward (+)
  legs: number; // 0 standing, 1 tucked away, -1 reaching forward
  breath: number; puff: number; // chest, and all feathers raised
  lid: number; // eyes: 0 open, 1 shut
  pupil: number; // 0 small, 1 wide
  sink: number; // body lowered over its feet
  air: number; // 0 standing (turns about its feet), 1 flying (turns about its middle)
};
export const REST: OwlPose = {
  yaw: -0.36, pitch: 0, roll: 0, headYaw: 0.3, headPitch: 0, headRoll: 0, fold: 1, flap: 0, raise: 0, lag: 0, twist: 0,
  fan: 0, tail: 0, legs: 0, breath: 0, puff: 0, lid: 0, pupil: 0.45, sink: 0, air: 0,
};

/** Where the owl is in its canvas: feet at (x, y), and how many CSS pixels tall it is from feet to crown. */
export type OwlView = { width: number; height: number; x: number; y: number; size: number; ratio: number;
  /** What it stands on, `thick` CSS pixels thick, sloping by `slope`: that hides the tail behind it. Infinity for the edge of a picture. */
  ledge?: { thick: number; slope: number } };

type Head = { body: number; wing: number; at: Record<string, [number, number]>; eye: { at: number[]; r: number; axis: number[] } };
export type OwlModel = { head: Head; bytes: ArrayBuffer; base: number };

let model: Promise<OwlModel> | undefined;
/** Fetches the owl once, however many places ask for it. */
export const loadOwl = (url = "/owl.bin") => (model ??= fetchOwl(url).catch((e) => { model = undefined; throw e; }));

async function fetchOwl(url: string): Promise<OwlModel> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`owl: ${res.status}`);
  const zipped = await res.arrayBuffer(), first = new Uint8Array(zipped, 0, 2);
  // The file is gzipped; a server that unzips it on the way is fine too.
  const bytes = first[0] === 0x1f && first[1] === 0x8b ? await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : zipped;
  const n = new DataView(bytes).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, n))), bytes, base: 4 + n };
}

/* ---------- shaders ---------- */
const SHARED = /* glsl */ `#version 300 es
precision highp float;
const vec3 MOON = vec3(-0.6986, 0.6587, 0.2794);
const vec3 NECK = vec3(0., .705, -.012);
vec3 spin(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;
const POSED = /* glsl */ `
uniform mat4 uView, uRoot, uSun;
uniform vec3 uHead;              // yaw, pitch, roll
uniform vec3 uLife;              // breath, puff, mirror
uniform vec3 uLegs;              // turn of the legs, sink
out vec4 vSun; out vec3 vP;
// Turns the head: roll, then nod, then yaw, each shared out along the neck by weight w.
vec3 turned(vec3 v, float w) {
  float a = uHead.z * w, c = cos(a), s = sin(a); v = vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
  a = uHead.y * w; c = cos(a); s = sin(a); v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  a = uHead.x * w; c = cos(a); s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}
vec3 body(vec3 p, float w) {
  float chest = exp(-pow((p.y - .52) / .17, 2.)) * (1. - w);
  p.xz *= 1. + uLife.x * .022 * chest; p.z += uLife.x * .006 * chest;
  p.y += uLife.x * .004 * smoothstep(.45, .8, p.y);
  p = NECK + turned(p - NECK, w);
  p.y -= uLegs.y * smoothstep(.03, .30, p.y);
  float leg = uLegs.z * smoothstep(.36, .04, p.y); p.x *= 1. - .52 * leg; p.y += leg * max(0., .15 - p.y) * .8; p.z -= leg * .09; // legs tucked in, belly narrow
  return p;
}
void place(vec3 p) { vec4 q = uRoot * vec4(p, 1.); vP = q.xyz; vSun = uSun * q; gl_Position = uView * q; }
`;
const FEATHER_VERT = SHARED + POSED + /* glsl */ `
layout(location = 0) in vec2 aQ;    // across (-1 to 1), along (0 to 1)
layout(location = 1) in vec4 iPos;  // place / 1.5, and how much it follows the head
layout(location = 2) in vec4 iRot;
layout(location = 3) in vec4 iForm; // length / .7, half width / .05, lift, curl
layout(location = 4) in vec4 iKind; // kind, seed, markings, darkness
layout(location = 5) in vec4 iMore; // cup, bone, under, how open the wing is
uniform sampler2D uLight;           // sky light: 3 across x 4 along for each feather
uniform float uRow;                 // feathers per row of that texture
out vec2 vQ; out vec3 vN, vOut; out float vLight; flat out vec4 vKind; flat out vec3 vForm;
float sky(float u, float t) {
  float r = t < .36 ? t / .36 : t < .70 ? 1. + (t - .36) / .34 : 2. + (t - .70) / .30, k = min(floor(r), 2.), i = float(gl_InstanceID);
  ivec2 at = ivec2(int(mod(i, uRow)) * 3 + int(u + 1.5), int(i / uRow) * 4 + int(k));
  return mix(texelFetch(uLight, at, 0).r, texelFetch(uLight, at + ivec2(0, 1), 0).r, r - k);
}
void main() {
  float L = iForm.x * .7, W = iForm.y * .05, lift = iForm.z * 3. - 1.5, curl = iForm.w * 3. - 1.5, cup = iMore.x * 2. - 1., u = aQ.x, t = aQ.y, w = iPos.w;
  float puff = uLife.y * (1. - w * .5) * (1. - iMore.w) * (abs(iKind.x * 255. - 3.) < .5 ? .08 : 1.); lift += puff * .30; L *= 1. + puff * .05;
  vec3 p = vec3(u * W, L * t * (1. - curl * curl * t * t / 6.), L * (lift * t + .5 * curl * t * t) - cup * W * u * u);
  vec3 n = normalize(vec3(2. * cup * u, -(lift + curl * t), 1.)), o = vec3(0., -lift * .35, 1.);
  p = iPos.xyz * 1.5 + spin(iRot, p); n = spin(iRot, n); o = spin(iRot, o);
  vec3 m = vec3(uLife.z, 1., 1.); p = body(p * m, w); n = turned(n * m, w); o = turned(o * m, w);
  vN = mat3(uRoot) * n; vOut = mat3(uRoot) * normalize(o); vQ = aQ;
  vLight = mix(sky(u, t), .66 + .30 * t, iMore.w * .85);
  // Feathers round the neck lie in the head's shade; they get light when it turns away or bows.
  float bare = clamp(abs(uHead.x) * .6 + abs(uHead.y) * 1.5 - .3, 0., .85) * exp(-pow((iPos.y * 1.5 - .64) / .075, 2.));
  vLight = mix(vLight, max(vLight, .70 + .25 * t), bare);
  vKind = vec4(iKind.x * 255. + .5, iKind.yzw); vForm = vec3(L, W, iMore.w);
  place(p);
}`;
// What light does to a surface: moonlight with soft shadows, the night sky, a cool edge light from behind.
const LIT = /* glsl */ `
uniform highp sampler2DShadow uShade;
uniform float uEdge;
in vec4 vSun; in vec3 vP;
out vec4 o;
const vec3 EYE = vec3(0., .55, 6.);
float shade(vec3 n) {
  vec3 s = vSun.xyz * .5 + .5; s.z -= .0016 + .003 * (1. - max(dot(n, MOON), 0.));
  float k = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.283, r = .0034, sum = 0.;
  for (int i = 0; i < 6; i++) { float a = k + float(i) * 2.4, d = r * sqrt((float(i) + .5) / 6.); sum += texture(uShade, vec3(s.xy + d * vec2(cos(a), sin(a)), s.z)); }
  return sum / 6.;
}
vec3 film(vec3 c) { return pow(1. - exp(-c), vec3(1. / 2.2)); }
vec3 lit(vec3 colour, vec3 n, vec3 v, float open, float sky, float thin) {
  float nl = dot(n, MOON), sun = shade(n), d = mix(pow(clamp((nl + .04) / 1.04, 0., 1.), 1.40), pow(clamp((nl + .55) / 1.55, 0., 1.), 1.1), open); // thin open wings let light through
  vec3 moon = vec3(3.18, 3.06, 2.86) * d * sun * (.25 + .75 * sky);
  moon += vec3(1.05, .97, .82) * thin * clamp(-nl, 0., 1.) * mix(.35, 1., sun);        // moonlight through a thin open wing
  float up = n.y * .5 + .5;
  vec3 air = mix(vec3(.022, .026, .040), vec3(.150, .185, .280), up) * (.07 + 1.05 * sky * sky);
  float rim = pow(1. - max(dot(n, v), 0.), 2.6) * smoothstep(-.1, .8, dot(n, normalize(vec3(.80, .32, -.50))));
  return colour * (moon + air) + vec3(.16, .22, .36) * rim * uEdge * sky;
}
`;
const FEATHER_FRAG = SHARED + LIT + /* glsl */ `
in vec2 vQ; in vec3 vN, vOut; in float vLight; flat in vec4 vKind; flat in vec3 vForm;
float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float n = i.x + i.y * 57.; return mix(mix(hash(n), hash(n + 1.), f.x), mix(hash(n + 57.), hash(n + 58.), f.x), f.y); }
float band(float x, float at, float w) { return smoothstep(w, w * .45, abs(x - at)); }
void main() {
  float u = vQ.x, t = vQ.y, a = abs(u), seed = vKind.y, mark = vKind.z; int kind = int(vKind.x);
  // The outline: rounded for body feathers, pointed for hair and ears, long and blunt for flight feathers.
  float side = kind == 4 ? mix(.9, .25, t) * sqrt(max(0., 1. - t * t))
    : kind == 5 ? min(1., .55 + 1.4 * t) * pow(max(0., 1. - t), .62) * 1.25
    : kind == 3 ? min(1., .62 + 1.2 * t) * sqrt(max(0., 1. - pow(max(0., (t - .80) / .20), 2.4)))
    : min(1., .45 + 1.7 * t) * sqrt(max(0., 1. - pow(max(0., (t - .50) / .50), 2.1)));
  float frayed = kind == 3 ? 0. : (noise(vec2(u * 7. + seed * 91., t * 2.)) - .5) * .30 * t;
  float gap = side + frayed - a, alpha = clamp(gap / max(fwidth(gap), 1e-4) + .5, 0., 1.);
  if (alpha < .06) discard;

  vec3 n = normalize(mix(normalize(vN), normalize(vOut), .58)), v = normalize(EYE - vP);
  if (dot(n, v) < -.18) n = -n; // seen from behind

  // Markings: white, with dark streaks and bars.
  float m = 0., bend = t + .16 * a * a;
  if (kind == 1) m = smoothstep(mix(.16, .42, t), mix(.04, .20, t), a) * smoothstep(.34, .60, t) * smoothstep(1.02, .90, t);
  else if (kind == 2) m = max(band(bend, .55, .085), band(bend, .86, .095)) * smoothstep(1.05, .75, a);
  else if (kind == 3) {
    float x = (vForm.x * (1. - t) + .012 * a) / .058 + .35 + seed * .12, k = abs(fract(x) - .5);
    m = smoothstep(mix(.27, .33, vForm.z), mix(.35, .41, vForm.z), k + .05 * noise(vec2(u * 3., seed * 60. + t * 5.)) - .025) * (.60 + .40 * t) * mix(.72, 1., smoothstep(.95, -.2, u)) * mix(1., .80, vForm.z);
  } else if (kind == 5) m = smoothstep(.40, .14, a) * smoothstep(.10, .40, t);
  m = clamp(m * mark * (.86 + .28 * noise(vec2(u * 5. + seed * 40., t * 9.))), 0., 1.); m *= 2. - m;
  float down = noise(vec2(u * 6. + seed * 77., t * 14. - a * 6.));
  vec3 colour = vec3(.885, .872, .850) * (.93 + .09 * down);
  colour = mix(colour, vec3(.040, .032, .028), m * .97);
  colour = mix(colour, vec3(.052, .042, .037), vKind.w * (2. - vKind.w));
  if (kind == 3) colour *= 1. - .30 * smoothstep(.10, .0, a) * step(.02, t);                 // the quill
  float root = mix(.70, 1., smoothstep(.0, .5, t));                                          // covered by the feathers above
  float thin = kind == 5 ? .75 : vForm.z;                                                    // ears and open wings let light through
  vec3 c = lit(colour, n, v, thin, vLight * mix(root, 1., vForm.z), thin * .55 * (1. - m * .8));
  o = vec4(film(c), alpha); // the alpha only decides how many of the pixel's samples are covered
}`;
const SHADE_FRAG = `#version 300 es
precision mediump float;
in vec2 vQ; flat in vec4 vKind; out vec4 o;
void main() { float t = vQ.y; if (abs(vQ.x) > min(1., .5 + 1.6 * t) * sqrt(max(0., 1. - pow(max(0., (t - .6) / .4), 2.)))) discard; o = vec4(1.); }`;

const SOLID_VERT = SHARED + POSED + /* glsl */ `
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor; layout(location = 2) in float aKind; layout(location = 3) in vec2 aMore; // head weight, sky light
out vec3 vN; out float vLight; flat out int vKind; out vec3 vRest;
void main() {
  vec3 p = aPos * 1.5, n = aNor; int k = int(aKind + .5), foot = k / 8; vKind = k - foot * 8; vRest = p;
  if (foot > 0) { // legs swing round the hip
    float a = uLegs.x, c = cos(a), s = sin(a); vec3 hip = vec3(foot == 1 ? -.088 : .088, .150, .010), d = p - hip;
    p = hip + vec3(d.x, c * d.y - s * d.z, s * d.y + c * d.z); n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z);
    n = normalize(n);
  } else { p = body(p, aMore.x); n = turned(n, aMore.x); }
  vN = mat3(uRoot) * n; vLight = aMore.y; place(p);
}`;
const SOLID_FRAG = SHARED + LIT + /* glsl */ `
in vec3 vN; in float vLight; flat in int vKind; in vec3 vRest;
void main() {
  vec3 n = normalize(vN), v = normalize(EYE - vP), h = normalize(v + MOON); vec3 c;
  if (vKind == 1) { // beak and claws: polished horn
    c = lit(vec3(.030, .028, .032), n, v, 0., vLight, 0.);
    c += vec3(1.9, 1.85, 1.8) * pow(max(dot(n, h), 0.), 70.) * shade(n) + vec3(.10, .14, .22) * pow(1. - max(dot(n, v), 0.), 2.) * vLight;
  } else if (vKind == 2) c = lit(vec3(.62, .60, .57) * (.94 + .06 * sin(vRest.y * 420. + vRest.x * 900.)), n, v, 0., vLight, 0.);
  else c = lit(vec3(.66, .65, .63), n, v, 0., vLight, 0.);
  o = vec4(film(c), 1.);
}`;

const LEDGE_VERT = `#version 300 es
layout(location = 0) in vec2 aQ; uniform mat4 uView; uniform vec2 uLedge;
void main() { float x = aQ.x * 4.; gl_Position = uView * vec4(x, x * uLedge.y - .004 - uLedge.x * aQ.y, .095, 1.); }`;
const LEDGE_FRAG = `#version 300 es
precision mediump float; out vec4 o; void main() { o = vec4(0.); }`;

const EYE_VERT = SHARED + POSED + /* glsl */ `
layout(location = 0) in vec2 aQ; // from the middle of the eye outwards, and round it
uniform vec4 uEye; uniform vec3 uAxis; uniform float uSide;
out vec3 vN; out vec2 vE;
void main() {
  float a = aQ.x * 1.75, b = aQ.y * 6.2831853; vec3 z = normalize(vec3(uAxis.x * uSide, uAxis.yz)), x = normalize(cross(vec3(0., 1., 0.), z)), y = cross(z, x);
  vec3 d = sin(a) * (cos(b) * x + sin(b) * y) + cos(a) * z; vE = sin(a) * vec2(cos(b), sin(b)) * vec2(uSide, 1.);
  vec3 p = vec3(uEye.x * uSide, uEye.yz) + d * uEye.w;
  vN = mat3(uRoot) * turned(d, 1.); place(body(p, 1.));
}`;
const EYE_FRAG = SHARED + LIT + /* glsl */ `
in vec3 vN; in vec2 vE; uniform float uLid, uPupil;
float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  vec3 n = normalize(vN), v = normalize(EYE - vP);
  float r = length(vE), a = atan(vE.y, vE.x), iris = .800, pupil = mix(.26, .50, uPupil);
  // The iris: burning amber, lighter round the pupil, with fine rays and a dark outer ring.
  float ray = .5 + .5 * sin(a * 34. + 3. * sin(a * 7.)) * sin(a * 13. + 1.7), k = clamp((r - pupil) / (iris - pupil), 0., 1.);
  vec3 amber = mix(vec3(1.15, .560, .045), vec3(.800, .170, .006), smoothstep(.10, .95, k)); amber *= .80 + .32 * ray * (1. - k * .5);
  float glow = .55 + .80 * smoothstep(-.7, .8, dot(vE, normalize(vec2(uAxis2(), -.62))));
  vec3 c = amber * glow * 1.05;
  float w = max(fwidth(r), .004);
  c = mix(vec3(.004), c, smoothstep(pupil - w, pupil + w, r)); c *= mix(1., .10, smoothstep(iris - .13, iris + .01, r));
  // The brow keeps the top of the eye in shadow.
  c *= mix(.30, 1., smoothstep(.62, -.10, vE.y)) * mix(.55, 1., shade(n));
  // The Moon and the sky mirrored in the wet surface.
  vec3 m = reflect(-v, n); float hit = dot(m, normalize(vec3(-.42, .46, .78)));
  c += vec3(1.9, 1.95, 2.0) * smoothstep(.976, .990, hit) + vec3(.006, .009, .015) * smoothstep(.3, 1., hit);
  // Eyelids: the upper one slants down towards the beak, which makes the stare.
  float top = mix(.60, -.62, uLid) + vE.x * .30, low = mix(-1.05, -.62, uLid) - vE.x * .06, y = vE.y + (r * r) * .10;
  float shut = max(smoothstep(top - w, top + w, y), smoothstep(low + w, low - w, y)), line = max(smoothstep(.10, .02, abs(y - top)), smoothstep(.10, .02, abs(y - low)));
  vec3 lid = lit(mix(vec3(.40, .385, .37) * (.86 + .14 * sin(r * 60.)), vec3(.010), max(line, 1. - uLid * 1.4)), n, v, 0., .55, 0.);
  c = mix(c, lid, shut); c = mix(c, vec3(.004, .0035, .004), smoothstep(iris - .01, iris + .04, r) * (1. - shut * uLid));
  o = vec4(film(c), 1.);
}`.replace("uAxis2()", ".78");

/* ---------- small matrix helpers (column order, like WebGL) ---------- */
type M4 = Float32Array;
const times = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
function turnAbout(px: number, py: number, pz: number, yaw: number, pitch: number, roll: number): M4 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
  // yaw * pitch * roll
  const m = [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, sy * cx, -sx, cy * cx];
  return new Float32Array([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0,
    px - (m[0] * px + m[3] * py + m[6] * pz), py - (m[1] * px + m[4] * py + m[7] * pz), pz - (m[2] * px + m[5] * py + m[8] * pz), 1]);
}
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const BODY_ROWS = 4, WING_ROWS = 9, TAIL = 20, SHADE = 1024;
const SHOULDER = [0.165, 0.6, -0.03];

export type OwlPainter = { draw: (pose: OwlPose, view: OwlView) => void; stop: () => void; canvas: HTMLCanvasElement };

export function paintOwl(canvas: HTMLCanvasElement, model: OwlModel): OwlPainter | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, stencil: false })!;
  if (!gl) return null;
  const { head, bytes, base } = model;
  const part = <T>(name: string, make: { new (b: ArrayBuffer, o: number, n: number): T }) => new make(bytes, base + head.at[name][0], head.at[name][1]);

  const program = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error("owl: " + gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error("owl: " + gl.getProgramInfoLog(p));
    const at: Record<string, WebGLUniformLocation | null> = {};
    return { p, u: (name: string) => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
  };
  const plume = program(FEATHER_VERT, FEATHER_FRAG), plumeShade = program(FEATHER_VERT, SHADE_FRAG), solid = program(SOLID_VERT, SOLID_FRAG), eye = program(EYE_VERT, EYE_FRAG), ledge = program(LEDGE_VERT, LEDGE_FRAG);

  const buffer = (target: number, data: ArrayBufferView | number, use: number = gl.STATIC_DRAW) => { const b = gl.createBuffer()!; gl.bindBuffer(target, b); if (typeof data === "number") gl.bufferData(target, data, use); else gl.bufferData(target, data, use); return b; };
  // One blade: three points across, some rows along.
  const blade = (rows: number) => {
    const q: number[] = [], ix: number[] = [], stops = rows === 4 ? [0, 0.36, 0.7, 1] : Array.from({ length: rows }, (_, i) => i / (rows - 1));
    for (let k = 0; k < rows; k++) for (let j = -1; j <= 1; j++) q.push(j, stops[k]);
    for (let k = 0; k < rows - 1; k++) for (let j = 0; j < 2; j++) { const a = k * 3 + j; ix.push(a, a + 1, a + 4, a, a + 4, a + 3); }
    return { q: buffer(gl.ARRAY_BUFFER, new Float32Array(q)), ix: buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix)), n: ix.length };
  };
  const skyTexture = (data: Uint8Array, count: number) => {
    const per = 64, w = per * 3, h = Math.ceil(count / per) * 4, px = new Uint8Array(w * h);
    for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) px[(Math.floor(i / per) * 4 + k) * w + (i % per) * 3 + j] = data[i * 12 + k * 3 + j];
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  };

  /* ----- the coat ----- */
  const coat = blade(BODY_ROWS), coatVao = gl.createVertexArray()!;
  gl.bindVertexArray(coatVao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, coat.ix); gl.bindBuffer(gl.ARRAY_BUFFER, coat.q);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  buffer(gl.ARRAY_BUFFER, part("body", Uint8Array));
  ([[1, gl.SHORT, 0], [2, gl.SHORT, 8], [3, gl.UNSIGNED_BYTE, 16], [4, gl.UNSIGNED_BYTE, 20], [5, gl.UNSIGNED_BYTE, 24]] as const).forEach(([i, type, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, type, true, 28, off); gl.vertexAttribDivisor(i, 1); });
  // The last byte of a coat feather is 0: never part of an open wing.
  const coatSky = skyTexture(part("bodyLight", Uint8Array), head.body);

  /* ----- wings and tail: worked out here for every picture in which they move ----- */
  const count = head.wing, moving = count * 2 + TAIL, STRIDE = 20;
  const rows = blade(WING_ROWS), live = new Float32Array(moving * STRIDE), liveBuf = buffer(gl.ARRAY_BUFFER, live.byteLength, gl.DYNAMIC_DRAW), wingVao = gl.createVertexArray()!;
  gl.bindVertexArray(wingVao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rows.ix); gl.bindBuffer(gl.ARRAY_BUFFER, rows.q);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const aim = (from: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, liveBuf); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, STRIDE * 4, (from * STRIDE + i * 4) * 4); gl.vertexAttribDivisor(i + 1, 1); } };
  const wingLight = part("wingLight", Uint8Array), wingSky = skyTexture(wingLight, count), tailSky = skyTexture(new Uint8Array(TAIL * 12).map((_, i) => 60 + 36 * Math.floor((i % 12) / 3)), TAIL);
  const folded = new DataView(bytes, base + head.at.wing[0], count * 28), open = part("open", Float32Array);
  const rest = Array.from({ length: count }, (_, i) => {
    const s = (k: number) => folded.getInt16(i * 28 + k, true) / 32767, c = (k: number) => folded.getUint8(i * 28 + k) / 255;
    return { p: [s(0) * 1.5, s(2) * 1.5, s(4) * 1.5], q: [s(8), s(10), s(12), s(14)], L: c(16) * 0.7, W: c(17), lift: c(18) * 3 - 1.5, curl: c(19) * 3 - 1.5, kind: c(20), seed: c(21), mark: c(22), dark: c(23), cup: c(24) * 2 - 1, open: Array.from(open.subarray(i * 8, i * 8 + 8)) };
  });

  // A turn that puts the length along (ax, ay, az) and the face towards (bx, by, bz).
  const q4 = [0, 0, 0, 1];
  const lie = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    const d = ax * bx + ay * by + az * bz; bx -= ax * d; by -= ay * d; bz -= az * d; l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l;
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, t = cx + ay + bz;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q4[0] = (az - by) / s; q4[1] = (bx - cz) / s; q4[2] = (cy - ax) / s; q4[3] = s / 4; }
    else if (cx > ay && cx > bz) { const s = Math.sqrt(1 + cx - ay - bz) * 2; q4[0] = s / 4; q4[1] = (ax + cy) / s; q4[2] = (bx + cz) / s; q4[3] = (az - by) / s; }
    else if (ay > bz) { const s = Math.sqrt(1 + ay - cx - bz) * 2; q4[0] = (ax + cy) / s; q4[1] = s / 4; q4[2] = (by + az) / s; q4[3] = (bx - cz) / s; }
    else { const s = Math.sqrt(1 + bz - cx - ay) * 2; q4[0] = (bx + cz) / s; q4[1] = (by + az) / s; q4[2] = s / 4; q4[3] = (cy - ax) / s; }
  };
  const write = (at: number, x: number, y: number, z: number, L: number, W: number, lift: number, curl: number, kind: number, seed: number, mark: number, dark: number, cup: number, wide: number) => {
    const o = at * STRIDE;
    live[o] = x / 1.5; live[o + 1] = y / 1.5; live[o + 2] = z / 1.5; live[o + 3] = 0; live[o + 4] = q4[0]; live[o + 5] = q4[1]; live[o + 6] = q4[2]; live[o + 7] = q4[3];
    live[o + 8] = L / 0.7; live[o + 9] = Math.min(1, W); live[o + 10] = (lift + 1.5) / 3; live[o + 11] = (curl + 1.5) / 3; live[o + 12] = kind; live[o + 13] = seed; live[o + 14] = mark; live[o + 15] = dark;
    live[o + 16] = (cup + 1) / 2; live[o + 17] = 0; live[o + 18] = 0; live[o + 19] = wide;
  };
  const OPEN = 1.27, N = 28, REACH = 0.90, spanX = new Float32Array(N + 1), spanZ = new Float32Array(N + 1);
  const wingInto = (from: number, pose: OwlPose) => {
    // The arm bends along its length: the hand trails behind the stroke.
    const bent = (a: number) => pose.flap + pose.lag * (0.35 * ramp(0.10, 0.43, a) + 0.65 * ramp(0.38, 0.86, a));
    for (let i = 1; i <= N; i++) { const b = bent(((i - 0.5) / N) * REACH); spanX[i] = spanX[i - 1] + (Math.cos(b) * REACH) / N; spanZ[i] = spanZ[i - 1] + (Math.sin(b) * REACH) / N; }
    const cs = Math.cos(pose.raise), sn = Math.sin(pose.raise), ct = Math.cos(pose.twist), st = Math.sin(pose.twist);
    for (let i = 0; i < count; i++) {
      const f = rest[i], a0 = f.open[0] * OPEN, c0 = f.open[1] * OPEN, L1 = f.open[4] * OPEN, [, , ang0, up, , lift1, curl1, cup1] = f.open;
      const shut = pose.fold >= 1 ? 1 : pose.fold <= 0 ? 0 : ramp(0, 1, clamp(pose.fold * 1.45 - 0.45 * (1 - a0 / 0.635)));
      if (shut === 1) { q4[0] = f.q[0]; q4[1] = f.q[1]; q4[2] = f.q[2]; q4[3] = f.q[3]; write(from + i, f.p[0], f.p[1], f.p[2], f.L, f.W, f.lift, f.curl, f.kind, f.seed, f.mark, f.dark, f.cup, 0); continue; }
      // Raise the whole wing in its own plane, then bend it along the arm.
      const a = Math.max(0, a0 * cs - c0 * sn), c = c0 * cs + a0 * sn, ang = ang0 + pose.raise, over = a0 * cs - c0 * sn - a;
      const k = clamp(a / REACH, 0, 0.9999) * N, j = Math.floor(k), e = k - j, tip = clamp((ang0 - 0.3) / 1.2), b = bent(a), b2 = b + pose.lag * 0.22 * tip;
      const tx = Math.cos(b2), tz = Math.sin(b2), nx = Math.sin(b), nz = -Math.cos(b), n2x = Math.sin(b2), n2z = -Math.cos(b2);
      // The chord runs along the body, tipped by the twist.
      const chx = -nx * st, chy = ct, chz = -nz * st, sa = Math.sin(ang), ca = Math.cos(ang);
      const px = SHOULDER[0] + mix(spanX[j], spanX[j + 1], e) + over + chx * c + nx * up, py = SHOULDER[1] + chy * c, pz = SHOULDER[2] + mix(spanZ[j], spanZ[j + 1], e) + chz * c + nz * up;
      lie(sa * tx - ca * chx, -ca * chy, sa * tz - ca * chz, n2x * ct, st, n2z * ct);
      let s = 1; const g = f.q;
      if (q4[0] * g[0] + q4[1] * g[1] + q4[2] * g[2] + q4[3] * g[3] < 0) s = -1;
      if (shut > 0) { for (let m = 0; m < 4; m++) q4[m] = mix(q4[m] * s, g[m], shut); const l = Math.hypot(q4[0], q4[1], q4[2], q4[3]) || 1; for (let m = 0; m < 4; m++) q4[m] /= l; }
      const load = -pose.lag * 0.35 * tip;
      write(from + i, mix(px, f.p[0], shut), mix(py, f.p[1], shut), mix(pz, f.p[2], shut), mix(L1, f.L, shut), mix(f.W * OPEN * 0.98, f.W, shut), mix(lift1, f.lift, shut), mix(curl1 + load, f.curl, shut), f.kind, f.seed, f.mark, f.dark, mix(cup1, f.cup, shut), 1 - shut);
    }
  };
  const tailInto = (from: number, pose: OwlPose) => {
    const swing = -0.24 + pose.tail, wide = 0.026 + 0.110 * pose.fan;
    for (let i = 0; i < 12; i++) {
      const k = i - 5.5, s = Math.abs(k), a = k * wide * 0.9;
      lie(Math.sin(a), -Math.cos(a) * Math.cos(swing), Math.sin(swing) * Math.cos(a), k * 0.03, 0, -1);
      write(from + i, k * 0.0070, 0.150, -0.172 + s * 0.0022, 0.385 - s * 0.006, 0.58, 0.0, 0.10, 3 / 255, 0.2 + 0.05 * (s % 2), 0.72, 0, 0.12, pose.fan * 0.8);
    }
    for (let i = 0; i < 8; i++) {
      const k = i - 3.5, a = k * wide * 1.2;
      lie(Math.sin(a), -Math.cos(a) * Math.cos(swing), Math.sin(swing) * Math.cos(a), k * 0.05, 0, 1);
      write(from + 12 + i, k * 0.030, 0.175, -0.125 - Math.abs(k) * 0.004, 0.20, 0.92, 0.06, -0.2, 0, i / 8, 0, 0, 0.2, 0);
    }
  };

  /* ----- skin, beak and feet ----- */
  const meshVao = gl.createVertexArray()!;
  gl.bindVertexArray(meshVao);
  const n = head.at.meshKind[1], more = new Uint8Array(n * 2), hw = part("meshHead", Uint8Array), sl = part("meshLight", Uint8Array);
  for (let i = 0; i < n; i++) { more[i * 2] = hw[i]; more[i * 2 + 1] = sl[i]; }
  buffer(gl.ARRAY_BUFFER, part("meshPos", Int16Array)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 0, 0);
  buffer(gl.ARRAY_BUFFER, part("meshNor", Int8Array)); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 0, 0);
  buffer(gl.ARRAY_BUFFER, part("meshKind", Uint8Array)); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0);
  buffer(gl.ARRAY_BUFFER, more); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, true, 0, 0);
  buffer(gl.ELEMENT_ARRAY_BUFFER, part("meshTri", Uint16Array)); const meshCount = head.at.meshTri[1];

  /* ----- eyes ----- */
  const eyeVao = gl.createVertexArray()!, eq: number[] = [], ei: number[] = [], ER = 14, ES = 32;
  for (let i = 0; i <= ER; i++) for (let j = 0; j <= ES; j++) { eq.push(i / ER, j / ES); if (i < ER && j < ES) { const a = i * (ES + 1) + j; ei.push(a, a + ES + 1, a + ES + 2, a, a + ES + 2, a + 1); } }
  gl.bindVertexArray(eyeVao);
  buffer(gl.ARRAY_BUFFER, new Float32Array(eq)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ei));
  const ledgeVao = gl.createVertexArray()!;
  gl.bindVertexArray(ledgeVao); buffer(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  /* ----- the shadow picture: the owl as the Moon sees it ----- */
  const shadeTex = gl.createTexture()!, shadeFbo = gl.createFramebuffer()!;
  gl.bindTexture(gl.TEXTURE_2D, shadeTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadeTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const sunMatrix = (radius: number, cy: number): M4 => {
    // Moon direction as the z axis of the shadow picture.
    const z = [-0.6986, 0.6587, 0.2794], l = Math.hypot(...z), Z = z.map((v) => v / l), xl = Math.hypot(Z[2], Z[0]), X = [Z[2] / xl, 0, -Z[0] / xl], Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], k = 1 / radius;
    return new Float32Array([X[0] * k, Y[0] * k, -Z[0] * k * 0.8, 0, X[1] * k, Y[1] * k, -Z[1] * k * 0.8, 0, X[2] * k, Y[2] * k, -Z[2] * k * 0.8, 0, -X[1] * cy * k, -Y[1] * cy * k, Z[1] * cy * k * 0.8, 1]);
  };

  let last = "";
  const draw = (pose: OwlPose, view: OwlView) => {
    if (gl.isContextLost()) return;
    const W = Math.round(view.width * view.ratio), H = Math.round(view.height * view.ratio);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    // Wings and tail only when they moved.
    const key = [pose.fold, pose.flap, pose.raise, pose.lag, pose.twist, pose.fan, pose.tail].map((v) => v.toFixed(4)).join();
    if (key !== last) { last = key; wingInto(0, pose); live.copyWithin(count * STRIDE, 0, count * STRIDE); tailInto(count * 2, pose); gl.bindBuffer(gl.ARRAY_BUFFER, liveBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, live); }

    const root = turnAbout(0, 0.45 * pose.air, 0.085 * (1 - pose.air), pose.yaw, pose.pitch, pose.roll);
    const spread = 1 - pose.fold, sun = sunMatrix(mix(0.80, 1.30, clamp(spread * 1.5)), 0.42);
    // The camera: far away, looking up at the owl a little.
    const S = view.size, far = 6, lookUp = turnAbout(0, 0.3, 0, 0, 0.07, 0), ox = (2 * view.x) / view.width - 1, oy = 1 - (2 * view.y) / view.height;
    const lens = new Float32Array([(2 * S) / view.width, 0, 0, 0, 0, (2 * S) / view.height, 0, 0, -ox / far, -oy / far, -0.4, -1 / far, ox, oy, 0, 1]);
    const cam = times(lens, lookUp);

    const setup = (g: ReturnType<typeof program>, eyeView: M4) => {
      gl.useProgram(g.p);
      gl.uniformMatrix4fv(g.u("uView"), false, eyeView); gl.uniformMatrix4fv(g.u("uRoot"), false, root); gl.uniformMatrix4fv(g.u("uSun"), false, sun);
      gl.uniform3f(g.u("uHead"), pose.headYaw, pose.headPitch, pose.headRoll); gl.uniform3f(g.u("uLife"), pose.breath, pose.puff, 1);
      gl.uniform3f(g.u("uLegs"), pose.legs > 0 ? pose.legs * 1.9 : pose.legs * 0.75, pose.sink, Math.max(0, pose.legs));
      gl.uniform1i(g.u("uShade"), 1); gl.uniform1i(g.u("uLight"), 0); gl.uniform1f(g.u("uRow"), 64); gl.uniform1f(g.u("uEdge"), 1);
    };
    const feathers = (g: ReturnType<typeof program>) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, coatSky); gl.bindVertexArray(coatVao);
      gl.drawElementsInstanced(gl.TRIANGLES, coat.n, gl.UNSIGNED_SHORT, 0, head.body);
      gl.uniform3f(g.u("uLegs"), 0, pose.sink, 0); // the tuck of the legs is not for wings and tail
      gl.bindVertexArray(wingVao); gl.bindTexture(gl.TEXTURE_2D, wingSky);
      for (const side of [1, -1]) { gl.uniform3f(g.u("uLife"), pose.breath, pose.puff, side); aim(side > 0 ? 0 : count); gl.drawElementsInstanced(gl.TRIANGLES, rows.n, gl.UNSIGNED_SHORT, 0, count); }
      gl.uniform3f(g.u("uLife"), pose.breath, pose.puff, 1); gl.bindTexture(gl.TEXTURE_2D, tailSky); aim(count * 2);
      gl.drawElementsInstanced(gl.TRIANGLES, rows.n, gl.UNSIGNED_SHORT, 0, TAIL);
    };

    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    // 1. Shadows.
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFbo); gl.viewport(0, 0, SHADE, SHADE); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    setup(plumeShade, sun); feathers(plumeShade);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // 2. The owl.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadeTex);
    if (view.ledge) { // drawn into the depth only, so the page shows through where the branch or picture is
      gl.useProgram(ledge.p); gl.bindVertexArray(ledgeVao); gl.colorMask(false, false, false, false);
      gl.uniformMatrix4fv(ledge.u("uView"), false, lens); gl.uniform2f(ledge.u("uLedge"), Math.min(9, view.ledge.thick / S), view.ledge.slope);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.colorMask(true, true, true, true);
    }
    setup(solid, cam); gl.bindVertexArray(meshVao); gl.drawElements(gl.TRIANGLES, meshCount, gl.UNSIGNED_SHORT, 0);
    setup(eye, cam); gl.bindVertexArray(eyeVao);
    gl.uniform4f(eye.u("uEye"), head.eye.at[0], head.eye.at[1], head.eye.at[2], head.eye.r); gl.uniform3f(eye.u("uAxis"), head.eye.axis[0], head.eye.axis[1], head.eye.axis[2]);
    gl.uniform1f(eye.u("uLid"), pose.lid); gl.uniform1f(eye.u("uPupil"), pose.pupil);
    for (const side of [1, -1]) { gl.uniform1f(eye.u("uSide"), side); gl.drawElements(gl.TRIANGLES, ei.length, gl.UNSIGNED_SHORT, 0); }
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    setup(plume, cam); feathers(plume);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
  };
  return { draw, canvas, stop: () => { gl.getExtension("WEBGL_lose_context")?.loseContext(); } };
}

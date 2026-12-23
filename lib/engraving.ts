/**
 * How the Marble Rocks are drawn at night (lib/gorge.ts): like an engraving, with thin lines that each
 * run at one height above the water, so they bend round the rocks, and that are wide where the rock is
 * light. The marble starts out white, and the moonlight turns it blue on the way to the end of the page.
 */
export const RINGS = 8; // how many rings the water can have at the same time

const COMMON = `
uniform float uTime; uniform float uDpr; // seconds | pixels of the canvas in one CSS pixel
uniform float uNear; uniform vec2 uPoint; // how near the end of the page is, 0 to 1 | the pointer, 0 to 1 from the bottom left
float lum(vec3 c){ return dot(c, vec3(0.27, 0.6, 0.13)); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
// How blue the marble is.
float blue(){ return smoothstep(0.08, 0.92, uNear); }
// The colour of a line. shine: how much light it gets, 0 to 1. own: the colour of the real rock there, without its brightness.
vec3 ink(float shine, vec3 own){
  vec3 white = mix(vec3(0.33, 0.34, 0.39), vec3(0.80, 0.795, 0.785), smoothstep(0.0, 0.50, shine));
  white = mix(white, vec3(1.0, 0.985, 0.955), smoothstep(0.46, 0.92, shine))*mix(vec3(1.0), own, 0.75);
  vec3 moonlit = mix(vec3(0.085, 0.140, 0.32), vec3(0.36, 0.52, 0.86), smoothstep(0.0, 0.50, shine));
  return mix(white*0.86, mix(moonlit, vec3(0.88, 0.95, 1.0), smoothstep(0.44, 0.95, shine)), blue());
}
// The colour between the lines: darker near, a little lighter far away.
vec3 ground(float far){
  return mix(mix(vec3(0.040, 0.047, 0.084), vec3(0.060, 0.070, 0.118), far), mix(vec3(0.026, 0.044, 0.105), vec3(0.044, 0.072, 0.152), far), blue());
}
// y: what the lines count; px: how much it changes per pixel; gap: pixels between two lines; tone: 0 to 1. Returns how much of a line there is.
float lines(float y, float px, float gap, float tone, out float number){
  float want = log2(max(gap*px, 1e-6)/0.01), k = floor(want), f = want - k, s = 0.01*exp2(k), q = y/s, n = floor(q + 0.5), away = abs(q - n)*s/px;
  number = n*s;
  float odd = mod(n, 2.0), wide = gap*0.52*tone*mix(exp2(-f), 1.0, step(odd, 0.5)*f);
  wide *= 1.0 - odd*smoothstep(0.30, 0.95, f);
  return clamp(wide - away + 0.5, 0.0, 1.0)*smoothstep(0.02, 0.30, wide);
}
// The drawing is a background: strongest at the foot of the window, at its sides and where the light
// falls, fainter behind the words in the middle, and it fades upwards into the night. shape: width to
// height of the window; in a narrow one the words reach nearly from side to side.
float strength(vec2 at, float shine, float shape){
  float words = shape < 1.2 ? 0.32 : 0.18;
  return 0.66*mix(0.55, 1.0, uNear)*mix(1.0, 0.40, smoothstep(0.20, 0.95, at.y))*mix(0.50, 1.0, smoothstep(words, words + 0.32, abs(at.x - 0.43)))*mix(0.74, 1.36, smoothstep(0.35, 0.95, shine));
}
// A broad band of light follows the pointer. at: the place in the window, 0 to 1.
float beam(vec2 at){ float band = dot(at - uPoint, normalize(vec2(1.0, 0.42))); return 0.30*exp(-band*band*16.0); }`;

export const LAND_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; in float vNear; in vec3 vP; in vec3 vNormal; flat in float vHidden;
uniform sampler2D uRock; uniform sampler2D uBehind; uniform sampler2D uMap; uniform vec3 uCam;
uniform float uShow; uniform float uFine; uniform vec2 uCanvas; uniform vec3 uGlow; // how much shows | 1 on the page, 0 in the water | size | the Moon: place and strength
out vec4 outCol;
${COMMON}
float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
void main(){
  if (vP.y < 0.09*noise(vP.xz*1.9 + uTime*0.25)) discard; // small waves wash the foot of the rock
  vec4 day = texture(uRock, vUv);
  // Every point of the photo belongs to one sheet of rock. Where this sheet runs on behind a nearer
  // one, the photo shows the nearer rock, so a second picture fills in what is hidden there.
  float same = 1.0 - smoothstep(0.018, 0.030, abs(texture(uMap, vUv).r - vNear));
  float a = day.a; vec3 c = day.rgb;
  if (vHidden > 0.5) c = mix(texture(uBehind, vUv).rgb, c, same); else a *= same;
  a *= uShow; if (a < 0.02) discard;
  vec3 n = normalize(vNormal), lin = c*c, wide = textureLod(uRock, vUv, 3.0).rgb;
  float far = distance(vP, uCam), l = sqrt(lum(lin)), around = sqrt(lum(pow(textureLod(uRock, vUv, 5.5).rgb, vec3(2.0))));
  float tone = clamp(0.50 + (l - around)*1.9, 0.0, 1.0)*0.72 + clamp((around - 0.18)*1.25, 0.0, 1.0)*0.42;
  tone = clamp(pow(tone, 1.55)*0.98, 0.035, 0.80);
  float y = vP.y + 0.05*noise(vP.xz*0.9) + 0.02*noise(vP.xz*4.0), px = length(vec2(dFdx(y), dFdy(y))), id;
  float line = lines(y, min(px, 0.5), 3.6*uDpr, tone, id);
  // The outline.
  float rim = 1.0 - smoothstep(0.55, 1.5, abs(day.a - 0.5)/max(fwidth(day.a), 0.004)/uDpr*0.9);
  line = max(line, rim*step(0.5, 1.0 - vHidden)*0.9);
  // Every face of the rock takes the light a little differently, and the marble round the Moon shines most.
  vec2 at = gl_FragCoord.xy/uCanvas, to = (at - uGlow.xy)*uCanvas/uCanvas.y;
  float shine = 0.31 + beam(at) + 0.42*(dot(n, normalize(vec3(-0.55, 0.45, -0.70))) - 0.45) + 0.10*(noise(vec2(id*31.0, vP.z*0.8)) - 0.5);
  shine *= mix(1.0, 0.62, 1.0 - exp(-far*0.010));
  shine += uGlow.z*(0.62*exp(-dot(to, to)*3.2) + 0.20*exp(-dot(to, to)*0.7));
  vec3 own = wide/max(lum(wide), 0.06);
  // What the water mirrors is drawn at full strength; the water makes it faint itself.
  vec3 col = mix(ground(1.0 - exp(-far*0.012))*mix(0.62, 1.0, uNear), ink(clamp(shine, 0.0, 1.0), own), min(1.0, line*mix(1.0, strength(at, shine, uCanvas.x/uCanvas.y), uFine)));
  outCol = vec4(col*a, a);
}`;

export const WATER_FRAG = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uFocal; uniform vec2 uMid; uniform vec3 uCam;
uniform sampler2D uUnder; uniform float uDeep; // the mirrored picture and how many pixels it reaches down
uniform vec4 uMoon; uniform float uWet; uniform vec4 uRings[${RINGS}]; // the Moon: direction and strength | how much of the water shows
out vec4 outCol;
${COMMON}
// Noise together with its slope.
vec3 bumps(vec2 p){
  vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.0 - 15.0) + 10.0), d = 30.0*f*f*(f*(f - 2.0) + 1.0);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), e = hash(i + vec2(1.0, 1.0));
  return vec3(a + (b - a)*u.x + (c - a)*u.y + (a - b - c + e)*u.x*u.y, d*(vec2(b - a, c - a) + (a - b - c + e)*u.yx));
}
void main(){
  vec2 p = gl_FragCoord.xy;
  float down = uMid.y - p.y;
  if (down <= 0.0 || uWet <= 0.0) discard;
  float dx = (p.x - uMid.x)/uFocal, dy = down/uFocal, t = uCam.y/dy;
  vec2 at = vec2(uCam.x + dx*t, uCam.z + t);
  float footZ = t*t/(uFocal*uCam.y), footX = t/uFocal; // how much water one pixel covers, in metres
  // Small waves on slow water: the wind leaves some patches rough and some smooth as glass.
  float wind = 0.30 + 1.25*smoothstep(0.30, 0.78, bumps(at*vec2(0.045, 0.030) + vec2(uTime*0.012, uTime*0.02)).x);
  vec2 slope = vec2(0.0); float rough = 0.0, size = 3.4, amp = 0.0062;
  mat2 turn = mat2(0.80, 0.60, -0.60, 0.80); mat2 m = mat2(1.0);
  for (int i = 0; i < 6; i++) {
    vec2 q = m*at/size; q.y += uTime*(0.20 + 0.10*float(i))/sqrt(size); q.x += uTime*0.05*float(i);
    float keep = 1.0 - smoothstep(0.25, 0.9, max(footZ, footX)/size);
    vec2 g = (bumps(q).yz*m); slope += g*amp*keep; rough += amp*amp*(1.0 - keep);
    size *= 0.52; amp *= 0.92; m = turn*m;
  }
  slope *= wind; rough = sqrt(rough)*wind;
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 r = uRings[i]; if (r.w <= 0.0) continue;
    vec2 to = at - r.xy; float d = length(to), front = r.z*1.5, k = d - front;
    slope += to/max(d, 0.05)*cos(k*5.5)*exp(-k*k*1.1)*r.w*exp(-r.z*0.5)/(1.0 + d*0.30)*(1.0 - smoothstep(0.15, 0.7, footZ));
  }
  // What this bit of water mirrors: the same place upside down, pushed up and down by the slope.
  float lift = 2.0*(slope.y + slope.x*dx)*uFocal, side = 2.0*slope.x*dy*uFocal*1.6;
  float y = abs(down + lift) + 0.75, spread = rough*2.0*uFocal + 0.6;
  vec3 mirror = vec3(0.0); float sum = 0.0;
  for (int i = -3; i <= 3; i++) {
    float k = float(i)/1.6, w = exp(-k*k*0.8), yy = abs(y + k*spread) + 0.5;
    vec2 uv = vec2((p.x + side)/uSize.x, 1.0 - min(yy, uDeep - 1.0)/uDeep);
    mirror += w*textureLod(uUnder, uv, clamp(log2(spread*0.55), 0.0, 4.0)).rgb; sum += w;
  }
  // Drawn with lines as well: short dashes, wide where the mirrored rock is light and under the Moon.
  float tone = clamp((lum(mirror/sum) - 0.10)*2.1, 0.0, 1.0), near = clamp(down/(uSize.y*0.22), 0.0, 1.0), id;
  float path = uMoon.w*exp(-pow((p.x - uMid.x - uFocal*uMoon.x/uMoon.z)/(uSize.x*(0.016 + 0.060*near)), 2.0));
  float row = down + slope.y*uFocal*0.55, gap = mix(3.0, 7.5, near)*uDpr, n = floor(row/gap);
  float dash = bumps(vec2(p.x/(uDpr*mix(26.0, 120.0, near)) + uTime*0.10*(hash(vec2(n, 3.0)) - 0.5), n*1.7)).x;
  float line = lines(row, 1.0, gap, clamp((tone*0.80 + path*0.75)*smoothstep(0.22, 0.62, dash) + 0.05, 0.0, 0.9), id);
  float shine = 0.26 + beam(p/uSize) + 0.45*path + 0.25*(dash - 0.5);
  vec3 col = mix(ground(0.0)*0.72, ink(clamp(shine, 0.0, 1.0), vec3(1.0)), min(1.0, line*strength(p/uSize, shine, uSize.x/uSize.y)));
  outCol = vec4(col*uWet, uWet);
}`;

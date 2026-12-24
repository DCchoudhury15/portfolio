import { playHorn } from "@/lib/blogSounds";
import { ALL, NOISE, program, type Scene } from "@/lib/skyScene";

/**
 * The background of the travel posts: a lake at dusk under the same sky. Mountains stand behind it in
 * mist, and a night train with lit windows crosses it on a long low bridge. Reading is travelling: the
 * train goes from the left edge at the top of a post to the right edge at its end, and the land passes by
 * as you scroll, the near things fast and the far ones slowly. A click on the train and it sounds its horn.
 *
 * Everything is worked out for each pixel, in units of about one degree of the view: x to the right of
 * the middle of the window, y up from the far shore of the lake.
 */

const FRAG = `
precision highp float;
uniform vec2 uSize; uniform float uDpr; uniform float uShare; uniform float uTime;
uniform float uUnit; uniform float uShore; // one unit in pixels; how far down the window the far shore is
uniform float uPan; uniform float uTrain; uniform vec3 uMoon; uniform float uHorn;
const float BASE = -1.75, DECK = 0.20; // the water under the bridge, and its deck
const float COACH = 2.05, COACHES = 9.0;
${NOISE}
float cover(float d, float px){ return clamp(d/px + 0.5, 0.0, 1.0); }

// The last light of the day: amber on the horizon, rose over it, then the blue of the night.
vec3 dusk(float x, float y){
  float side = 0.74 + 0.26*cos((x - 16.0)*0.035);
  y = max(y, 0.0);
  return side*(vec3(186.0, 102.0, 48.0)*exp(-y/3.3) + vec3(104.0, 50.0, 62.0)*exp(-y/7.0) + vec3(10.0, 26.0, 58.0)*exp(-y/16.0));
}

// How high the land stands over the water: snow mountains, hills, and the wooded shore.
float peaks(float x){ float r = ridged(vec2(x*0.043, 5.3)); return 1.5 + 8.8*pow(r, 1.55) + 1.2*ridged(vec2(x*0.27, 8.7))*r; }
float broad(float x){ return 8.8*pow(ridged(vec2(x*0.043, 5.3)), 1.55); }
float hills(float x){ return 0.7 + 4.6*pow(fbm(vec2(x*0.085, 2.4)), 1.6) + 0.45*fbm(vec2(x*0.6, 6.1)); }
float woods(float x){
  float c = floor(x/0.16), t = fract(x/0.16);
  return 0.10 + 1.5*pow(fbm(vec2(x*0.11, 9.4)), 1.7) + (0.10 + 0.28*hash(vec2(c, 3.3)))*(1.0 - abs(2.0*t - 1.0))*smoothstep(0.28, 0.5, noise(vec2(x*0.21, 4.2)));
}
vec4 over(vec4 a, vec4 b){ return a + b*(1.0 - a.a); }

// Everything beyond the lake at height y, as colour times cover, and cover.
vec4 beyond(float x, float y, float px){
  float xf = x + uPan*0.045, xh = x + uPan*0.13 + 40.0, xw = x + uPan*0.30 + 90.0;
  vec3 light = dusk(x, 0.4);
  vec4 c = vec4(0.0);
  float h = peaks(xf);
  if (y < h + px) {
    // Smaller ridges branch off down the faces; the side that looks to the last light is a little brighter.
    float down = h - y, rock = fbm(vec2(xf*0.9, y*1.5));
    vec2 on = vec2(xf*0.42 + 0.10*down, y*0.36 + 0.25*rock);
    float relief = ridged(on) - ridged(on + vec2(0.055, 0.02));
    float lit = clamp(0.30*clamp((broad(xf + 0.8) - broad(xf - 0.8))*0.5, 0.0, 1.0) + relief*2.4, 0.0, 1.0)*smoothstep(5.5, 0.2, down);
    vec3 col = vec3(17.0, 20.0, 37.0)*(0.8 + 0.4*rock) + vec3(40.0, 40.0, 58.0)*lit;
    float snow = smoothstep(5.6, 7.4, y + (rock - 0.5)*2.6 + lit);
    col = mix(col, mix(vec3(52.0, 56.0, 80.0), vec3(132.0, 128.0, 148.0), min(1.0, lit*1.5)), snow*0.8);
    col = mix(col, light*0.62, exp(-max(y, 0.0)/2.6)*0.80); // mist, lit from behind
    c = vec4(col, 1.0)*cover(h - y, px);
  }
  h = hills(xh);
  if (y < h + px) {
    vec3 col = mix(vec3(12.0, 14.0, 26.0), light*0.40, exp(-max(y, 0.0)/0.95)*0.75);
    c = over(vec4(col, 1.0)*cover(h - y, px), c);
  }
  h = woods(xw);
  if (y < h + px) {
    vec3 col = mix(vec3(5.0, 7.0, 13.0), light*0.16, exp(-max(y, 0.0)/0.35)*0.6);
    // Villages: a few warm windows close to the water.
    vec2 cell = vec2(floor(xw/0.42), floor(y/0.24));
    float town = smoothstep(0.60, 0.72, noise(vec2(cell.x*0.045, 7.7)));
    if (y > 0.0 && cell.y < 3.0 && hash(cell + 3.1) < 0.42*town) {
      vec2 at = vec2((cell.x + 0.25 + 0.5*hash(cell + 9.2))*0.42 - xw, (cell.y + 0.3 + 0.4*hash(cell + 5.5))*0.24 - y);
      float d = length(at)*uUnit;
      col += vec3(255.0, 186.0, 112.0)*(clamp(1.5 - d, 0.0, 1.0)*0.8 + 0.22*exp(-d*0.45))*(0.6 + 0.4*hash(cell + 1.7));
    }
    c = over(vec4(col, 1.0)*cover(h - y, px), c);
  }
  return c;
}

// The bridge, its masts and wire, and the train on it. low: 1 for the picture in the water, which has
// no small parts.
vec4 bridge(float x, float y, float px, float low){
  float bx = x + uPan;
  vec4 c = vec4(0.0);
  vec3 rim = dusk(x, 0.6)*0.30;
  // Masts with an arm, and the wire that hangs between them.
  float m = mod(bx, 5.4) - 2.7, wire = DECK + 1.36 + 0.10*(m*m/7.3), top = DECK + 1.62;
  float mast = cover(0.035 - abs(abs(m) - 2.7), px*0.8)*step(DECK, y)*step(y, top);
  float arm = cover(0.022 - abs(y - DECK - 1.50), px*0.8)*step(2.2, abs(m));
  float line = clamp(1.0 - abs(y - wire)/(px*0.9), 0.0, 1.0)*0.5;
  c = vec4(vec3(9.0, 10.0, 16.0), 1.0)*max(max(mast, arm), line)*(1.0 - low);
  // The train.
  float back = uTrain - x, long_ = COACH*COACHES, floor_ = DECK + 0.10;
  float glow = smoothstep(-0.5, 0.8, back)*smoothstep(long_ + 0.6, long_ - 0.8, back)*exp(-abs(y - floor_ - 0.36)*1.55);
  c.rgb += vec3(255.0, 176.0, 104.0)*0.13*glow;
  if (back > -0.1 && back < long_ && y > DECK - 0.1 && y < DECK + 1.1) {
    float car = floor(back/COACH), in_ = back - car*COACH;
    float nose = car < 0.5 ? smoothstep(0.0, 0.55, in_) : 1.0; // the engine leans back at its front
    float roof = floor_ + 0.40 + 0.24*nose - 0.05*smoothstep(0.18, 0.0, min(in_, COACH - in_))*step(0.5, car);
    float body = cover(roof - y, px)*cover(y - floor_ - 0.05, px)*cover(min(in_ - 0.04, COACH - 0.05 - in_), px);
    vec3 col = vec3(13.0, 17.0, 30.0) + rim*smoothstep(roof - 0.10, roof, y) + vec3(20.0, 10.0, 6.0)*smoothstep(0.03, 0.0, abs(y - floor_ - 0.14) - 0.02);
    float seat = in_/0.255, pane = fract(seat), n = floor(seat);
    float tall = car < 0.5 ? 0.0 : cover(0.105 - abs(y - floor_ - 0.385), px)*cover((0.32 - abs(pane - 0.5))*0.255, px)*step(0.5, n)*step(n, 6.5);
    float lamp = hash(vec2(car, n)) < 0.13 ? 0.12 : 0.72 + 0.28*hash(vec2(n, car + 4.0));
    if (car < 0.5) { tall = cover(0.09 - abs(y - floor_ - 0.40), px)*cover(0.16 - abs(in_ - 0.62), px); lamp = 0.45; } // the driver's window
    col = mix(col, mix(vec3(255.0, 196.0, 122.0), vec3(255.0, 224.0, 176.0), hash(vec2(car, 2.0))), tall*lamp);
    float wheels = cover(floor_ + 0.06 - y, px)*step(0.25, abs(fract(in_/COACH*2.0) - 0.5)*2.0)*cover(y - DECK, px)*(1.0 - low);
    c = over(vec4(col, 1.0)*body, over(vec4(vec3(5.0, 6.0, 10.0), 1.0)*wheels, c));
  }
  // The headlight, a soft cone ahead of the engine.
  float ahead = -back, beam = ahead > 0.0 ? exp(-ahead*0.42)*exp(-pow(abs(y - floor_ - 0.22)/(0.10 + 0.16*ahead), 1.5)) : 0.0;
  c.rgb += vec3(255.0, 232.0, 196.0)*(0.42*beam + 0.9*exp(-length(vec2(back - 0.06, y - floor_ - 0.22))*7.0))*(1.0 + 0.8*uHorn);
  // The deck and its piers.
  float p = abs(mod(bx, 2.7) - 1.35), thick = 0.10 + 0.05*smoothstep(0.55, 1.35, p); // a little deeper over each pier
  float deck = cover(DECK - y, px)*cover(y - DECK + 0.13 + thick, px);
  float pier = cover(0.13 + 0.05*smoothstep(-0.35, 0.1, y) - (1.35 - p), px)*step(y, DECK - 0.05)*cover(y - BASE, px);
  vec3 stone = vec3(8.0, 9.0, 15.0) + rim*0.7*smoothstep(DECK - 0.06, DECK, y);
  c = over(vec4(stone, 1.0)*max(deck, pier), c);
  return c;
}

// The windows and the headlight in the water: streaks of light, longer towards us. down: how far below
// the windows, upside down as they are there.
vec3 lamps(float x, float down){
  float back = uTrain - x, in_ = fract(back/COACH);
  float on = smoothstep(0.02, 0.16, in_)*smoothstep(0.98, 0.84, in_)*step(COACH, back)*step(back, COACH*COACHES);
  float pane = 0.74 + 0.26*cos(6.2832*(in_*COACH/0.255 - 0.5)), long_ = max(down, 0.0);
  float streak = down < 0.0 ? exp(-pow(down/0.15, 2.0)) : 0.50*exp(-pow(down/0.22, 2.0)) + 0.50*exp(-down/0.95);
  return streak*(vec3(255.0, 178.0, 104.0)*0.74*on*pane + vec3(255.0, 230.0, 194.0)*exp(-pow((back - 0.06)/(0.10 + 0.05*long_), 2.0)));
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uSize.y*uDpr - gl_FragCoord.y)/uDpr;
  float x = (p.x - uSize.x*0.5)/uUnit, y = (uShore - p.y)/uUnit, px = 1.0/uUnit;
  vec4 c;
  if (y >= 0.0) {
    c = beyond(x, y, px);
    c.rgb += dusk(x, y)*0.62*(1.0 - c.a); // the light is added to the sky, so the stars shine through it
  } else {
    // The lake: the land upside down, drawn out and broken by small waves that lie closer together far away.
    float d = -y, far = d + 0.5, row = sqrt(far)*11.0, wx = x + uPan*0.5;
    float wave = noise(vec2(wx*0.75/far, row*0.62 - uTime*0.30)) - 0.5, fine = noise(vec2(wx*2.3/far + 5.0, row*1.7 + uTime*0.55)) - 0.5;
    float wind = smoothstep(0.34, 0.66, fbm(vec2(wx*0.055, row*0.16 + uTime*0.015))); // where the wind touches it
    float shift = (wave*0.7 + fine*0.5)*(0.05 + 0.13*d)*(0.5 + wind);
    vec4 b = beyond(x + shift*0.5, d*1.05 + shift*0.8 + 0.05*d, px*2.0);
    vec3 up = vec3(8.0, 11.0, 22.0) + dusk(x, d*1.25 + 0.2)*0.62;
    vec3 col = mix(up, b.rgb/max(b.a, 0.001), b.a)*(0.50 + 0.10*wave);
    col = mix(col, vec3(7.0, 11.0, 22.0), smoothstep(1.0, 11.0, d)*0.62);
    // Fine lines where the waves catch the light, and the path of the Moon.
    float crest = pow(noise(vec2(wx*0.95/far, row*2.1 - uTime*0.45)), 3.5)*(0.35 + 0.65*noise(vec2(wx*0.33/far + 3.0, row*0.8)));
    col += (dusk(x, d*0.5)*0.40 + vec3(12.0, 16.0, 28.0))*crest*(0.35 + 1.15*wind);
    float path = exp(-pow((x - uMoon.x + shift*2.0)/(0.6 + d*0.34), 2.0))*uMoon.z;
    col += vec3(170.0, 182.0, 210.0)*path*(0.06 + 0.95*crest + 0.30*smoothstep(0.08, 0.40, fine));
    // The bridge and its windows in the water: longer, and broken by the waves.
    if (y < DECK) {
      float yb = y - BASE;
      if (yb < 0.0) {
        float xb = x + shift*0.35, up_ = BASE - yb*0.92 + shift*0.5;
        col *= 1.0 - bridge(xb, up_, px*2.2, 1.0).a*0.62*exp(yb*0.14);
        col += lamps(xb, up_ - DECK - 0.485)*clamp(0.60 + 1.1*fine + 0.6*wave + 0.8*crest, 0.12, 1.3); // broken by the waves
      }
    }
    c = vec4(col, 1.0);
  }
  if (y > BASE - 0.1) c = over(bridge(x, y, px, 0.0), c);
  // The near bank at the foot of the window: grass and a few pines, passing by fast.
  float nx = x*0.62 + uPan*1.35, foot = -(uSize.y - uShore)/uUnit;
  float g = floor(nx/0.075), blade = (0.06 + 0.34*pow(hash(vec2(g, 1.2)), 2.0))*(1.0 - abs(2.0*fract(nx/0.075) - 1.0));
  float bank = foot + 0.10 + 1.7*pow(noise(vec2(nx*0.16, 3.9)), 1.8) + blade*smoothstep(0.25, 0.6, noise(vec2(nx*0.4, 8.8)));
  if (y < bank + px) c = over(vec4(vec3(4.0, 5.0, 9.0), 1.0)*cover(bank - y, px), c);
  c.rgb += (hash(gl_FragCoord.xy + 0.7) - 0.5)*1.6*max(c.a, 0.4); // no steps in the soft light
  gl_FragColor = vec4(max(c.rgb, 0.0)/255.0, c.a)*uShare;
}`;

// The outline of the furthest mountains again, worked out here too: what is below it hides the stars.
const fract = (x: number) => x - Math.floor(x), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (x: number, y: number) => { const a = fract(x * 0.1031), b = fract(y * 0.1031), d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33); return fract((a + b + 2 * d) * (a + d)); };
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
const ridged = (x: number, y: number) => { let s = 0, a = 0.55; for (let i = 0; i < 5; i++) { const n = 1 - Math.abs(2 * noise(x, y) - 1); s += a * n * n; x *= 2.1; y *= 2.1; a *= 0.45; } return s; };
const peaks = (x: number) => { const r = ridged(x * 0.043, 5.3); return 1.5 + 8.8 * Math.pow(r, 1.55) + 1.2 * ridged(x * 0.27, 8.7) * r; };

export function openNightTrain(gl: WebGLRenderingContext): Scene {
  const p = program(gl, ALL, FRAG), quad = gl.createBuffer(), aPos = p.a("aPos");
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  let pan = 0, head = NaN, lastY = NaN, unit = 16, shore = 0, w = 0, horn = -1e9;
  const long = 2.05 * 9;
  const onTrain = (x: number, y: number) => { const tx = (x - w / 2) / unit, ty = (shore - y) / unit; return tx < head + 0.4 && tx > head - long && ty > -0.1 && ty < 1.4; };

  return {
    draw(n, share, calm) {
      w = n.w; unit = Math.min(34, Math.max(15, n.h * 0.0295)) * (w < 700 ? 0.72 : 1); shore = n.horizon;
      // The camera goes along with the train: the land passes by slowly on its own and faster while scrolling.
      const by = isNaN(lastY) ? 0 : n.y - lastY; lastY = n.y;
      if (!calm) pan += (n.dt / 60) * 0.5 + Math.max(-160, Math.min(160, by)) * 0.0085; else pan = n.y * 0.0085;
      // At the top of a post the whole train is at the left edge, at the end of it at the right one.
      const half = w / 2 / unit, from = -half + Math.min(long + 0.7, half * 1.1), to = from + (half - 0.9 - from) * n.scroll;
      head = isNaN(head) || calm ? to : head + (to - head) * (1 - Math.pow(0.965, n.dt));
      gl.useProgram(p.prog); gl.enable(gl.BLEND);
      gl.uniform2f(p.u("uSize"), n.w, n.h); gl.uniform1f(p.u("uDpr"), n.dpr); gl.uniform1f(p.u("uShare"), share); gl.uniform1f(p.u("uTime"), n.ms / 1000);
      gl.uniform1f(p.u("uUnit"), unit); gl.uniform1f(p.u("uShore"), shore); gl.uniform1f(p.u("uPan"), pan); gl.uniform1f(p.u("uTrain"), head);
      gl.uniform3f(p.u("uMoon"), (n.moon.x - n.w / 2) / unit, 0, n.moon.on * Math.min(1, Math.max(0, (shore - n.moon.y) / 60 + 1)));
      gl.uniform1f(p.u("uHorn"), Math.max(0, 1 - (n.ms - horn) / 1600));
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, Math.round(n.w * n.dpr), Math.round((n.h - shore + 34 * unit) * n.dpr)); // nothing of it is higher up
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST); gl.disableVertexAttribArray(aPos);
    },
    covers: (x, y) => (shore - y) / unit < peaks((x - w / 2) / unit + pan * 0.045),
    over: onTrain,
    press(x, y, { ms }) { if (onTrain(x, y)) { horn = ms; playHorn(); } },
  };
}

import { pluck } from "@/lib/blogSounds";
import { ALL, NOISE, program, type Scene } from "@/lib/skyScene";

/**
 * The background of the music posts: the mountains are made of sound. Rows of fine lines lie one behind
 * the other up to the horizon, each one the wave of the sound a moment earlier, so every beat starts at
 * the front and runs away into the night. They rise towards the pointer like strings, and a click plucks
 * them: rings run through the lines and a soft note sounds, low on the left and high on the right.
 */

const ROWS = 30, ACROSS = 512, PLUCKS = 4;

const VERT = `
precision highp float;
attribute vec3 aAt; // how far across (0 to 1), which row (0 the furthest, 1 the nearest), and the corner
uniform vec2 uSize; uniform float uTop; uniform float uTime; uniform float uWide; uniform float uShift;
uniform vec4 uHand; uniform vec4 uPluck[${PLUCKS}];
varying float vAcross; varying float vLight; varying float vRose; varying float vDeep; varying float vRow;
${NOISE}
float hump(float x, float at, float wide){ float d = (x - at)/wide; return exp(-d*d); }
float base(float r){ return uTop + (uSize.y + 26.0 - uTop)*pow(r, 1.42); }
// How high row r is at x, in pixels: loud at the sides and quiet in the middle, where the words are.
float loud(float x, float r){
  float u = x/uSize.x, wide = smoothstep(700.0, 1100.0, uSize.x);
  float where = mix(0.34 + 0.66*hump(u, 0.5, 0.34), 0.16 + hump(u, 0.13, 0.125) + hump(u, 0.87, 0.125), wide);
  float q = r*5.2 + uTime*0.42, k = 1.0/uWide; // the pattern runs from the front to the back
  float beat = exp(-3.0*fract(uTime*0.92 + r*1.15 - 0.15)); // about 55 beats a minute, one after the other through the rows
  float a = pow(noise(vec2(x*0.0130*k + 3.0, q)), 2.2), b = pow(noise(vec2(x*0.046*k + 11.0, q*1.6)), 2.4), c = noise(vec2(x*0.125*k, q*2.6));
  return where*(0.42 + 0.58*beat)*(a*0.72 + b*1.30*(0.16 + a) + c*0.20*(0.12 + a))*uSize.y*(0.10 + 0.105*r);
}
float rise(float x, float r, float y){
  float h = loud(x, r);
  vec2 d = vec2(x, y) - uHand.xy;
  h += uHand.z*exp(-dot(d*vec2(0.0105, 0.030), d*vec2(0.0105, 0.030)))*(26.0 + 5.0*sin(uTime*7.0 + r*20.0));
  for (int i = 0; i < ${PLUCKS}; i++) {
    vec4 p = uPluck[i];
    if (p.w <= 0.0) continue;
    float far = length((vec2(x, y) - p.xy)*vec2(1.0, 2.6)), run = p.z*430.0;
    h += p.w*30.0*exp(-p.z*1.5)*exp(-pow((far - run)/62.0, 2.0))*cos((far - run)*0.07);
  }
  return h;
}
void main(){
  float x = -30.0 + aAt.x*(uSize.x + 60.0), r = aAt.y, y0 = base(r), d = (uSize.x + 60.0)/${ACROSS - 1}.0;
  float h = rise(x + uShift*r, r, y0), kind = aAt.z;
  vec2 at = vec2(x, y0 - h);
  float strong = clamp(h/(uSize.y*0.085), 0.0, 1.0);
  vRow = r; vRose = strong; vLight = (0.20 + 0.80*pow(strong, 0.8))*(0.34 + 0.66*smoothstep(0.0, 0.35, r)); vAcross = 0.0; vDeep = 0.0;
  if (kind < 1.5) { // the dark body under the line, which hides the rows behind it
    if (kind < 0.5) at.y -= 1.0; // one pixel more, for a soft edge
    if (kind > 0.5) { float next = base(r + ${(1 / (ROWS - 1)).toFixed(5)}) - y0; at.y = y0 + next*2.4 + 4.0; }
    vDeep = 1.0; vAcross = at.y - (y0 - h);
  } else { // the line itself, as a thin ribbon
    float slope = (rise(x + uShift*r + d, r, y0) - rise(x + uShift*r - d, r, y0))/(2.0*d);
    vec2 n = normalize(vec2(slope, 1.0)); float side = kind < 2.5 ? -1.0 : 1.0, half_ = 0.55 + 0.30*r + 1.0;
    at += n*half_*side; vAcross = half_*side;
  }
  gl_Position = vec4(at.x/uSize.x*2.0 - 1.0, 1.0 - at.y/uSize.y*2.0, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying float vAcross; varying float vLight; varying float vRose; varying float vDeep; varying float vRow;
uniform float uShare;
void main(){
  vec3 silver = vec3(0.70, 0.71, 0.82), rose = vec3(0.93, 0.66, 0.71);
  if (vDeep > 0.5) { // a little light just under a loud crest, so the rows look round
    vec3 col = mix(vec3(0.026, 0.028, 0.046), vec3(0.019, 0.019, 0.029), vRow) + vec3(0.115, 0.066, 0.092)*vRose*exp(-max(vAcross, 0.0)/15.0);
    gl_FragColor = vec4(col, 1.0)*clamp(vAcross + 0.5, 0.0, 1.0)*uShare;
  } else {
    float a = clamp(0.55 + 0.30*vRow + 0.5 - abs(vAcross), 0.0, 1.0)*vLight*uShare;
    gl_FragColor = vec4(mix(silver, rose, vRose*0.85)*a, a);
  }
}`;

// The light behind the furthest row, like a stage far away.
const GLOW_FRAG = `
precision highp float;
uniform vec2 uSize; uniform float uDpr; uniform float uTop; uniform float uShare; uniform float uTime;
void main(){
  vec2 p = vec2(gl_FragCoord.x, uSize.y*uDpr - gl_FragCoord.y)/uDpr;
  float up = max(0.0, uTop + 8.0 - p.y)/uSize.y, u = p.x/uSize.x;
  float beat = 0.88 + 0.12*exp(-3.0*fract(uTime*0.92 + 0.85)); // the beat, when it gets there
  float side = 0.62 + 0.38*cos((u - 0.72)*4.2);
  vec3 c = vec3(0.225, 0.115, 0.135)*exp(-up/0.05)*beat + vec3(0.105, 0.068, 0.125)*exp(-up/0.15) + vec3(0.022, 0.026, 0.060)*exp(-up/0.4);
  gl_FragColor = vec4(c*side*uShare, 0.0);
}`;

export function openSoundLines(gl: WebGLRenderingContext): Scene {
  const p = program(gl, VERT, FRAG), g = program(gl, ALL, GLOW_FRAG);
  // The same net of corners for every row: two for the body and two for the line at each place across.
  const at = new Float32Array(ROWS * ACROSS * 4 * 3), order = new Uint16Array(ROWS * (ACROSS - 1) * 12);
  let a = 0, o = 0;
  for (let r = 0; r < ROWS; r++) for (let i = 0; i < ACROSS; i++) for (let k = 0; k < 4; k++) { at[a++] = i / (ACROSS - 1); at[a++] = r / (ROWS - 1); at[a++] = k; }
  for (let r = 0; r < ROWS; r++) for (const k of [0, 2]) for (let i = 0; i < ACROSS - 1; i++) { const v = (r * ACROSS + i) * 4 + k; for (const x of [v, v + 1, v + 4, v + 4, v + 1, v + 5]) order[o++] = x; } // from the back to the front
  const net = gl.createBuffer(), rows = gl.createBuffer(), quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, net); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rows); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  let top = 0, w = 0, hand = 0, hx = 0, hy = 0;
  const plucks: { x: number; y: number; t0: number }[] = [];

  return {
    draw(n, share, calm) {
      w = n.w; top = n.horizon - n.h * 0.055;
      // The lines rise slowly to the pointer and sink back when it leaves them.
      const here = n.hand.on && n.hand.y > top - 30, k = 1 - Math.pow(0.86, n.dt);
      hand += ((here ? 1 : 0) - hand) * (1 - Math.pow(0.93, n.dt));
      if (here) { hx += (n.hand.x - hx) * k; hy += (n.hand.y - hy) * k; }
      const sec = calm ? 6.3 : n.ms / 1000;
      const common = (q: ReturnType<typeof program>) => { gl.useProgram(q.prog); gl.uniform2f(q.u("uSize"), n.w, n.h); gl.uniform1f(q.u("uTop"), top); gl.uniform1f(q.u("uTime"), sec); gl.uniform1f(q.u("uShare"), share); };
      gl.enable(gl.BLEND);
      common(g); gl.uniform1f(g.u("uDpr"), n.dpr);
      const aPos = g.a("aPos"); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(aPos);
      common(p);
      gl.uniform1f(p.u("uWide"), Math.min(1.25, Math.max(0.55, n.w / 1500))); gl.uniform1f(p.u("uShift"), n.y * 0.05); gl.uniform4f(p.u("uHand"), hx, hy, hand, 0);
      const list = new Float32Array(PLUCKS * 4);
      plucks.forEach((q, i) => { const age = (n.ms - q.t0) / 1000; list.set([q.x, q.y, age, age < 3.2 ? 1 : 0], i * 4); });
      gl.uniform4fv(p.u("uPluck"), list);
      const aAt = p.a("aAt"); gl.bindBuffer(gl.ARRAY_BUFFER, net); gl.enableVertexAttribArray(aAt); gl.vertexAttribPointer(aAt, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rows); gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(aAt); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    },
    covers: (_x, y) => y > top,
    press(x, y, { ms }) {
      if (y < top) return;
      plucks.push({ x, y, t0: ms }); if (plucks.length > PLUCKS) plucks.shift();
      pluck(x / w);
    },
  };
}

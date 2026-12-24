import lines from "@/lib/constellations.json";
import { program, type Scene, type SkyNow } from "@/lib/skyScene";

/**
 * The background of the tech posts: the same sky as a star chart. The real constellations are joined by
 * fine lines, like machines in a network, over a net of measuring lines, and small lights run along them
 * from star to star the way requests do. A star under the pointer lights up its whole constellation, and
 * a click on it sends a message to every star in it.
 */

export type Star = { sd: number; A: number; B: number; mag: number };
type Run = { from: number; to: number; len: number; at: number; hops: number; seen?: Set<number> };

const BLUE = [0.60, 0.70, 0.92], AMBER = [1.0, 0.72, 0.40];
const D = Math.PI / 180;

const PLACE = `
precision highp float;
uniform vec2 uTurn; uniform vec2 uLat; uniform vec3 uF; uniform vec3 uR; uniform vec3 uUp;
uniform vec2 uOrigin; uniform float uS; uniform float uDpr; uniform vec2 uSize;
// Where a point of the sky is in the window; z: how high it stands over the horizon (its sine), or -9 behind us.
vec3 place(vec3 p){
  float ch = p.y*uTurn.x - p.z*uTurn.y, sh = p.z*uTurn.x + p.y*uTurn.y;
  vec3 v = vec3(-sh, p.x*uLat.y - ch*uLat.x, p.x*uLat.x + ch*uLat.y);
  float Z = dot(v, uF), k = 2.0*uS/(1.0 + max(Z, -0.5));
  return vec3(uOrigin.x + k*dot(v, uR), uOrigin.y - k*dot(v, uUp), Z < -0.25 ? -9.0 : v.z);
}
vec4 onScreen(vec2 p){ return vec4(p.x/uSize.x*2.0 - 1.0, 1.0 - p.y/uSize.y*2.0, 0.0, 1.0); }`;

// A line between two stars. aAlong: how far along it (0 to 1), which side, how much is left free round
// the star at this end, and which constellation it belongs to (-1: the measuring net).
const LINE_VERT = `${PLACE}
attribute vec3 aP; attribute vec3 aQ; attribute vec4 aAlong; attribute float aLight;
uniform float uWide; uniform vec4 uLit; // two constellations that are lit up, and how much
varying float vAcross; varying float vLight; varying float vWarm; varying float vWide;
void main(){
  vec3 p = place(aP), q = place(aQ);
  vec2 way = q.xy - p.xy; float len = length(way);
  if (p.z < -0.02 || q.z < -0.02 || len < 0.5 || len > 1400.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  way /= len;
  float lit = max(abs(aAlong.w - uLit.x) < 0.5 ? uLit.y : 0.0, abs(aAlong.w - uLit.z) < 0.5 ? uLit.w : 0.0);
  float wide = uWide*(1.0 + 0.5*lit), half_ = wide*0.5 + 1.0, free = min(aAlong.z, len*0.3);
  vec2 at = mix(p.xy, q.xy, aAlong.x) + way*free*(aAlong.x < 0.5 ? 1.0 : -1.0) + vec2(-way.y, way.x)*half_*aAlong.y;
  vAcross = half_*aAlong.y; vWide = wide; vWarm = lit;
  vLight = aLight*(1.0 + 1.5*lit)*smoothstep(0.02, 0.30, mix(p.z, q.z, aAlong.x));
  gl_Position = onScreen(at);
}`;
const LINE_FRAG = `
precision mediump float;
varying float vAcross; varying float vLight; varying float vWarm; varying float vWide;
uniform vec3 uCool; uniform vec3 uHot; uniform float uHeat; uniform float uShare;
void main(){
  float a = clamp(vWide*0.5 + 0.5 - abs(vAcross), 0.0, 1.0)*min(1.0, vLight)*uShare;
  gl_FragColor = vec4(mix(uCool, uHot, max(vWarm, uHeat))*a, a*0.6);
}`;

// Small rings round the stars of the figures, and the glow of a star that a light has just reached.
const DOT_VERT = `${PLACE}
attribute vec3 aP; attribute vec4 aDot; // how big, how bright, 0 ring or 1 glow, which constellation
uniform vec4 uLit;
varying float vR; varying float vLight; varying float vGlow; varying float vWarm;
void main(){
  vec3 p = place(aP);
  if (p.z < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float lit = max(abs(aDot.w - uLit.x) < 0.5 ? uLit.y : 0.0, abs(aDot.w - uLit.z) < 0.5 ? uLit.w : 0.0);
  vR = aDot.x*(1.0 + 0.25*lit) + 1.5; vGlow = aDot.z; vWarm = max(lit, aDot.z);
  vLight = aDot.y*(1.0 + 1.2*lit)*smoothstep(0.02, 0.30, p.z);
  gl_PointSize = 2.0*vR*uDpr; gl_Position = onScreen(p.xy);
}`;
const DOT_FRAG = `
precision mediump float;
varying float vR; varying float vLight; varying float vGlow; varying float vWarm;
uniform vec3 uCool; uniform vec3 uHot; uniform float uShare;
void main(){
  float d = length(gl_PointCoord*2.0 - 1.0)*vR;
  float ring = clamp(1.0 - abs(d - (vR - 1.5)), 0.0, 1.0), glow = pow(max(0.0, 1.0 - d/vR), 2.2);
  float a = mix(ring, glow, vGlow)*min(1.0, vLight)*uShare;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uCool, uHot, vWarm)*a, a*mix(0.6, 0.0, vGlow));
}`;

export function openStarChart(gl: WebGLRenderingContext, stars: Star[]): Scene {
  const line = program(gl, LINE_VERT, LINE_FRAG), dot = program(gl, DOT_VERT, DOT_FRAG);
  const at = (i: number) => [stars[i].sd, stars[i].A, stars[i].B];
  const free = (i: number) => 5.5 + Math.max(0, 3.2 - stars[i].mag) * 1.5; // room round a star, more round a bright one
  // Who is joined to whom, and which constellation a star belongs to.
  const near = new Map<number, number[]>(), of = new Map<number, number>();
  const join = (a: number, b: number) => { const l = near.get(a) ?? []; if (!l.includes(b)) near.set(a, [...l, b]); };
  const quads: number[] = [];
  const quad = (p: number[], q: number[], fp: number, fq: number, group: number, l0: number, l1 = l0, t0 = 0, t1 = 1) => {
    for (const [t, side, f, l] of [[t0, -1, fp, l0], [t0, 1, fp, l0], [t1, -1, fq, l1], [t1, -1, fq, l1], [t0, 1, fp, l0], [t1, 1, fq, l1]]) quads.push(...p, ...q, t, side, f, group, l);
  };
  for (const [group, ...row] of lines as number[][]) for (let i = 1; i < row.length; i++) {
    const a = row[i - 1], b = row[i];
    if (near.get(a)?.includes(b)) continue;
    join(a, b); join(b, a); of.set(a, group); of.set(b, group);
    quad(at(a), at(b), free(a), free(b), group, 0.76);
  }
  const figures = quads.length / 11;
  // The measuring net: a circle every 15 degrees both ways, and small marks along the sky's equator.
  const on = (ha: number, dec: number) => [Math.sin(dec * D), Math.cos(dec * D) * Math.cos(ha * D), Math.cos(dec * D) * Math.sin(ha * D)];
  for (let ha = 0; ha < 360; ha += 15) for (let dec = -60; dec < 75; dec += 5) quad(on(ha, dec), on(ha, dec + 5), 0, 0, -1, 0.20);
  for (let dec = -60; dec <= 75; dec += 15) for (let ha = 0; ha < 360; ha += 5) quad(on(ha, dec), on(ha + 5, dec), 0, 0, -1, dec ? 0.20 : 0.40);
  for (let ha = 0; ha < 360; ha += 1) quad(on(ha, 0), on(ha, ha % 5 ? 0.35 : 0.8), 0, 0, -1, 0.42);
  const net = quads.length / 11 - figures;
  const fixed = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fixed); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quads), gl.STATIC_DRAW);
  const ringData = [...near.keys()].flatMap((i) => [...at(i), free(i) - 1.6, 0.62, 0, of.get(i)!]);
  const rings = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, rings); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ringData), gl.STATIC_DRAW);
  const moving = gl.createBuffer(), knots = [...near.keys()];

  // ---- the lights that run along the lines ----
  let runs: Run[] = [], flashes: { star: number; age: number; big: number }[] = [], wait = 0;
  const lit = [{ group: -2, on: 0 }, { group: -2, on: 0 }]; // the constellation at the pointer, and the one before it
  const apart = (a: number, b: number) => { const p = stars[a], q = stars[b]; return Math.acos(Math.min(1, p.sd * q.sd + p.A * q.A + p.B * q.B)) / D; };
  const run = (from: number, to: number, hops: number, seen?: Set<number>): Run => ({ from, to, len: Math.max(0.6, apart(from, to)), at: 0, hops, seen });
  const inView = (i: number, n: SkyNow) => {
    const p = stars[i], ch = p.A * n.ct - p.B * n.st, sh = p.B * n.ct + p.A * n.st, v = [-sh, p.sd * n.lat[1] - ch * n.lat[0], p.sd * n.lat[0] + ch * n.lat[1]];
    const d = (a: number[]) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2], Z = d(n.look[0]), k = (2 * n.s) / (1 + Z), x = n.ox + k * d(n.look[1]), y = n.oy - k * d(n.look[2]);
    return Z > 0 && v[2] > 0.12 && x > 0 && x < n.w && y > 0 && y < n.h;
  };
  const step = (n: SkyNow) => {
    const sec = n.dt / 60;
    wait -= sec;
    if (wait <= 0 && runs.length < 9) {
      wait = 0.35 + Math.random() * 0.9;
      for (let tries = 0; tries < 24; tries++) { // a star in the window that has not much going on
        const i = knots[(Math.random() * knots.length) | 0];
        if (!inView(i, n)) continue;
        const to = near.get(i)!; runs.push(run(i, to[(Math.random() * to.length) | 0], 3 + ((Math.random() * 6) | 0)));
        flashes.push({ star: i, age: 0, big: 0.6 });
        break;
      }
    }
    const next: Run[] = [];
    for (const r of runs) {
      r.at += (sec * 9) / r.len; // degrees a second
      if (r.at < 1) { next.push(r); continue; }
      flashes.push({ star: r.to, age: 0, big: r.seen ? 1 : 0.75 });
      const ways = near.get(r.to)!.filter((x) => x !== r.from);
      if (r.seen) { for (const x of ways) if (!r.seen.has(x)) { r.seen.add(x); next.push(run(r.to, x, 1, r.seen)); } }
      else if (r.hops > 1 && ways.length) { const x = ways[(Math.random() * ways.length) | 0]; next.push(run(r.to, x, r.hops - 1)); }
    }
    runs = next;
    flashes = flashes.filter((f) => (f.age += sec) < 1.1);
    // The constellation at the pointer.
    const group = n.star >= 0 ? of.get(n.star) ?? -2 : -2, k = 1 - Math.pow(0.88, n.dt);
    if (group !== lit[0].group && group >= 0) { lit[1] = { ...lit[0] }; lit[0] = { group, on: lit[1].group === group ? lit[1].on : 0 }; }
    lit[0].on += ((group === lit[0].group && group >= 0 ? 1 : 0) - lit[0].on) * k; lit[1].on *= 1 - k;
  };

  const point = (p: ReturnType<typeof program>, n: SkyNow) => {
    gl.useProgram(p.prog);
    gl.uniform2f(p.u("uTurn"), n.ct, n.st); gl.uniform2f(p.u("uLat"), n.lat[0], n.lat[1]);
    gl.uniform3fv(p.u("uF"), n.look[0]); gl.uniform3fv(p.u("uR"), n.look[1]); gl.uniform3fv(p.u("uUp"), n.look[2]);
    gl.uniform2f(p.u("uOrigin"), n.ox, n.oy); gl.uniform1f(p.u("uS"), n.s); gl.uniform1f(p.u("uDpr"), n.dpr); gl.uniform2f(p.u("uSize"), n.w, n.h);
    gl.uniform4f(p.u("uLit"), lit[0].group, lit[0].on, lit[1].group, lit[1].on);
    gl.uniform3fv(p.u("uCool"), BLUE); gl.uniform3fv(p.u("uHot"), AMBER);
  };
  const feed = (p: ReturnType<typeof program>, parts: [string, number][]) => {
    const all = parts.reduce((s, [, c]) => s + c, 0) * 4; let o = 0;
    const used = parts.map(([name, c]) => { const l = p.a(name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, all, o); o += c * 4; return l; });
    return () => used.forEach((l) => gl.disableVertexAttribArray(l));
  };
  const LINE: [string, number][] = [["aP", 3], ["aQ", 3], ["aAlong", 4], ["aLight", 1]], DOT: [string, number][] = [["aP", 3], ["aDot", 4]];

  return {
    draw(n, share, calm) {
      if (!calm) step(n);
      gl.enable(gl.BLEND);
      point(line, n);
      gl.uniform1f(line.u("uShare"), share); gl.uniform1f(line.u("uHeat"), 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, fixed); let done = feed(line, LINE);
      gl.uniform1f(line.u("uWide"), 1.0); gl.drawArrays(gl.TRIANGLES, figures, net);
      gl.uniform1f(line.u("uWide"), 1.15); gl.drawArrays(gl.TRIANGLES, 0, figures);
      done();
      // The running lights: a tail that gets brighter to its head.
      quads.length = 0;
      for (const r of runs) { const tail = Math.min(1, 2.6 / r.len); quad(at(r.from), at(r.to), 0, 0, -1, 0, 1, Math.max(0, r.at - tail), r.at); }
      if (quads.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, moving); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quads), gl.DYNAMIC_DRAW); done = feed(line, LINE);
        gl.uniform1f(line.u("uWide"), 2.0); gl.uniform1f(line.u("uHeat"), 1); gl.drawArrays(gl.TRIANGLES, 0, quads.length / 11); done();
      }
      point(dot, n); gl.uniform1f(dot.u("uShare"), share);
      gl.bindBuffer(gl.ARRAY_BUFFER, rings); done = feed(dot, DOT); gl.drawArrays(gl.POINTS, 0, ringData.length / 7); done();
      const dots: number[] = [];
      for (const f of flashes) { const k = 1 - f.age / 1.1; dots.push(...at(f.star), 9 + 9 * f.big, 0.85 * k * k * f.big, 1, -1); }
      for (const r of runs) { const a = at(r.from), b = at(r.to), v = a.map((x, i) => x + (b[i] - x) * r.at), l = Math.hypot(...v); dots.push(...v.map((x) => x / l), 5.5, 0.95, 1, -1); }
      if (dots.length) { gl.bindBuffer(gl.ARRAY_BUFFER, moving); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dots), gl.DYNAMIC_DRAW); done = feed(dot, DOT); gl.drawArrays(gl.POINTS, 0, dots.length / 7); done(); }
    },
    press(_x, _y, { star }) {
      const ways = near.get(star);
      if (!ways) return;
      const seen = new Set([star, ...ways]);
      flashes.push({ star, age: 0, big: 1.6 });
      for (const to of ways) runs.push(run(star, to, 1, seen));
    },
  };
}

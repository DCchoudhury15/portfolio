// The two sounds in the backgrounds of the blog, made in the browser like the owl's calls (lib/hoot.ts):
// a plucked string for the lines of the music posts and a train's horn far away for the travel posts.
// They only play after a click on the lines or the train.

let audio: AudioContext | null = null;
function open() {
  audio ??= new AudioContext();
  if (audio.state === "suspended") { // some phones only allow it at the very end of a tap
    void audio.resume();
    window.addEventListener("touchend", () => void audio?.resume(), { once: true });
  }
  return audio;
}
/** A little room round a sound: three soft echoes. */
function room(ctx: AudioContext, wet: number) {
  const inTo = ctx.createGain(), soft = ctx.createBiquadFilter();
  soft.type = "lowpass"; soft.frequency.value = 1500;
  inTo.connect(ctx.destination); inTo.connect(soft);
  for (const [time, loud] of [[0.11, 1], [0.23, 0.6], [0.41, 0.35]]) { const d = ctx.createDelay(1), g = ctx.createGain(); d.delayTime.value = time; g.gain.value = wet * loud; soft.connect(d).connect(g).connect(ctx.destination); }
  return inTo;
}

// Two octaves of the scale most blues and rock solos are played in, E minor with five notes.
const NOTES = [164.81, 196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33];

/** One string of a guitar, worked out as a string really behaves: a short noise that goes round and round and gets softer. across: 0 low to 1 high. */
export function pluck(across: number) {
  const ctx = open(), pitch = NOTES[Math.min(NOTES.length - 1, Math.max(0, Math.floor(across * NOTES.length)))];
  const rate = ctx.sampleRate, long = Math.round(rate * 2.6), round = Math.round(rate / pitch), buf = ctx.createBuffer(1, long, rate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < round; i++) d[i] = last = last * 0.45 + (Math.random() * 2 - 1) * 0.55;
  for (let i = round; i < long; i++) d[i] = 0.9965 * 0.5 * (d[i - round] + d[Math.max(0, i - round - 1)]);
  const src = ctx.createBufferSource(), out = ctx.createGain(), t = ctx.currentTime;
  src.buffer = buf; src.playbackRate.value = (pitch * (round + 0.5)) / rate; // exactly in tune, although a round is a whole number of steps
  out.gain.setValueAtTime(0.30, t); out.gain.setValueAtTime(0.30, t + 1.8); out.gain.linearRampToValueAtTime(0.0001, t + 2.6);
  src.connect(out).connect(room(ctx, 0.22)); src.start(t);
}

/** The horn of a train on the other side of the lake: two notes together, long and then short. */
export function playHorn() {
  const ctx = open(), out = room(ctx, 0.4), far = ctx.createBiquadFilter(), t = ctx.currentTime;
  far.type = "lowpass"; far.frequency.value = 900; far.connect(out);
  for (const [at, length] of [[0, 0.95], [1.15, 0.45]]) for (const [pitch, loud] of [[311.1, 0.05], [370, 0.045], [466.2, 0.022]]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), a = t + at;
    o.type = "sawtooth"; o.frequency.setValueAtTime(pitch * 0.985, a); o.frequency.linearRampToValueAtTime(pitch, a + 0.09); o.frequency.setValueAtTime(pitch, a + length); o.frequency.linearRampToValueAtTime(pitch * 0.97, a + length + 0.2);
    g.gain.setValueAtTime(0.0001, a); g.gain.linearRampToValueAtTime(loud, a + 0.08); g.gain.setValueAtTime(loud, a + length); g.gain.linearRampToValueAtTime(0.0001, a + length + 0.22);
    o.connect(g).connect(far); o.start(a); o.stop(a + length + 0.3);
  }
}

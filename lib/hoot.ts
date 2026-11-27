// Owl calls, made in the browser with the Web Audio API (no sound files): soft breathy hoots,
// a great horned owl's hoot series, bill clacks and a tawny owl's "ke-wick".

let audio: AudioContext | null = null;

function hoo(ctx: AudioContext, at: number, length: number, pitch: number, out: AudioNode) {
  // The voice: a low tone that rises into the note and slides down at the end.
  const tone = ctx.createOscillator();
  tone.type = "sine";
  tone.frequency.setValueAtTime(pitch * 0.9, at);
  tone.frequency.exponentialRampToValueAtTime(pitch, at + 0.06);
  tone.frequency.exponentialRampToValueAtTime(pitch * 0.88, at + length);
  // A slight wobble, so it sounds alive rather than like a test tone.
  const wobble = ctx.createOscillator(), depth = ctx.createGain();
  wobble.frequency.value = 6; depth.gain.value = pitch * 0.012;
  wobble.connect(depth).connect(tone.frequency);
  // A second, quieter tone an octave up gives the note some body.
  const over = ctx.createOscillator(), overGain = ctx.createGain();
  over.type = "sine"; overGain.gain.value = 0.12;
  over.frequency.setValueAtTime(pitch * 1.8, at);
  over.frequency.exponentialRampToValueAtTime(pitch * 2 * 0.88, at + length);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(1, at + 0.05);
  env.gain.setValueAtTime(1, at + length * 0.55);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(env); over.connect(overGain).connect(env);

  // Breath: soft filtered noise under the start of the note.
  const frames = Math.ceil(ctx.sampleRate * length);
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const breath = ctx.createBufferSource(); breath.buffer = buf;
  const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = pitch * 2; band.Q.value = 1.2;
  const breathGain = ctx.createGain();
  breathGain.gain.setValueAtTime(0.0001, at);
  breathGain.gain.exponentialRampToValueAtTime(0.18, at + 0.04);
  breathGain.gain.exponentialRampToValueAtTime(0.0001, at + length * 0.7);
  breath.connect(band).connect(breathGain).connect(out);

  env.connect(out);
  for (const node of [tone, wobble, over, breath]) { node.start(at); node.stop(at + length + 0.05); }
}

/** A short, sharp click of the bill snapping shut. */
function clack(ctx: AudioContext, at: number, out: AudioNode) {
  const frames = Math.ceil(ctx.sampleRate * 0.03);
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 6);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = 2600; band.Q.value = 2.5;
  const gain = ctx.createGain(); gain.gain.value = 2.4;
  src.connect(band).connect(gain).connect(out);
  src.start(at);
}

/** A thin, slightly raspy whistle that sweeps through the given pitches, for the "ke-wick". */
function whistle(ctx: AudioContext, at: number, length: number, pitches: number[], out: AudioNode) {
  const tone = ctx.createOscillator(); tone.type = "sawtooth";
  tone.frequency.setValueAtTime(pitches[0], at);
  pitches.slice(1).forEach((f, i) => tone.frequency.linearRampToValueAtTime(f, at + (length * (i + 1)) / (pitches.length - 1)));
  const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.Q.value = 4;
  band.frequency.setValueAtTime(pitches[0], at);
  pitches.slice(1).forEach((f, i) => band.frequency.linearRampToValueAtTime(f, at + (length * (i + 1)) / (pitches.length - 1)));
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(0.9, at + 0.02);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(band).connect(env).connect(out);
  tone.start(at); tone.stop(at + length + 0.02);
}

/**
 * The owl's calls:
 * - "hoot": a soft "hoo-hooo".
 * - "horned": the rhythmic "hoo, h'hoo, hoo, hoo" of a great horned owl, lower and longer.
 * - "clack": three sharp bill clacks, what owls do when they are annoyed.
 * - "kewick": a tawny owl's sharp "ke-wick!".
 */
export type OwlCall = "hoot" | "horned" | "clack" | "kewick";

/** Plays one call. Must be called from a click or tap, as browsers only allow sound after one. */
export function playOwl(call: OwlCall) {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const ctx = audio, now = ctx.currentTime + 0.02;
    // Muffled and quiet, like an owl a little way off in the dark.
    const soften = ctx.createBiquadFilter(); soften.type = "lowpass"; soften.frequency.value = call === "hoot" || call === "horned" ? 1200 : 4500;
    const volume = ctx.createGain(); volume.gain.value = call === "kewick" ? 0.1 : 0.22;
    soften.connect(volume).connect(ctx.destination);
    const vary = 1 + (Math.random() - 0.5) * 0.08;
    if (call === "hoot") {
      hoo(ctx, now, 0.28, 380 * vary, soften);
      hoo(ctx, now + 0.42, 0.62, 370 * vary, soften);
    } else if (call === "horned") {
      const p = 300 * vary;
      hoo(ctx, now, 0.36, p, soften);
      hoo(ctx, now + 0.5, 0.13, p * 1.04, soften);
      hoo(ctx, now + 0.68, 0.34, p, soften);
      hoo(ctx, now + 1.2, 0.48, p * 0.97, soften);
      hoo(ctx, now + 1.86, 0.5, p * 0.95, soften);
    } else if (call === "clack") {
      for (const t of [0, 0.09, 0.2]) clack(ctx, now + t, soften);
    } else {
      whistle(ctx, now, 0.09, [1250 * vary, 1400 * vary], soften);
      whistle(ctx, now + 0.16, 0.26, [1050 * vary, 1700 * vary, 1350 * vary], soften);
    }
  } catch {
    // No sound where Web Audio is missing; the owl still reacts.
  }
}

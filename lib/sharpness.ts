/**
 * How many dots the sky is drawn with for every CSS pixel. It starts as sharp as the screen, up to two
 * dots. When the pictures come too slowly for a second or so, it takes the next smaller number. When that
 * does not help (a phone that saves power shows only 30 pictures a second, however little there is to
 * draw), it goes back to the sharper one and stays there.
 */
const DOTS = [2, 1.6, 1.25], SLOW = 21, LOOK = 60, READY = 3000; // READY: the page is still being put together before this

export function sharpness(change: () => void) {
  let step = 0, done = false, first = 0, last = 0, before = 0, times: number[] = [];
  const at = (n: number) => Math.min(devicePixelRatio || 1, DOTS[n]);
  // The next number that really is smaller on this screen.
  const next = () => DOTS.findIndex((_, n) => n > step && at(n) < at(step) - 0.01);
  return {
    dots: () => at(step),
    /** Called for every picture, with the time it was asked for. */
    tick(ms: number) {
      const took = ms - last;
      last = ms;
      first ||= ms;
      if (done || took > 200 || ms - first < READY) return; // a hidden tab, or a long pause while the page gets ready
      if (times.push(took) < LOOK) return;
      const usual = times.sort((a, b) => a - b)[LOOK >> 1];
      times = [];
      if (before && usual > before * 0.85) { step = Math.max(0, step - 1); done = true; change(); return; }
      if (usual < SLOW) { before = 0; return; }
      const n = next();
      if (n < 0) { done = true; return; }
      before = usual; step = n; change();
    },
  };
}

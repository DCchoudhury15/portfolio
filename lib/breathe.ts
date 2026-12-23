/**
 * For long work: a function to call again and again in between. When the work has gone on for a few
 * milliseconds it waits a moment, so the page can draw. A tab nobody looks at needs no such pause, and
 * its timers are slow.
 */
export function breather() {
  let since = performance.now();
  return async () => {
    if (document.hidden || performance.now() - since < 5) return;
    await new Promise<void>((done) => setTimeout(done));
    since = performance.now();
  };
}

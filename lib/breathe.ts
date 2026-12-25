/**
 * For long work: a function to call again and again in between. When the work has gone on for a few
 * milliseconds it waits a moment, so the page can draw. A tab nobody looks at needs no such pause, and
 * its timers are slow.
 */
export function breather() {
  let since = performance.now();
  return async () => {
    if ((typeof document !== "undefined" && document.hidden) || performance.now() - since < 5) return;
    await new Promise<void>((done) => setTimeout(done));
    since = performance.now();
  };
}

/** Does something that can wait: once the page has loaded and the browser has nothing else to do. */
export function idle(work: () => void) {
  const then = () => { if ("requestIdleCallback" in window) requestIdleCallback(work, { timeout: 1200 }); else setTimeout(work, 300); };
  if (document.readyState === "complete") then(); else addEventListener("load", then, { once: true });
}

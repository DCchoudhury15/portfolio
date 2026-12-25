let there: Promise<void> | null = null;

/**
 * Waits until the first screen is there, with its letters and pictures: large things for further down wait for
 * it, so they do not get in its way. Someone who scrolls right away does not wait, and nobody waits long.
 */
export function firstScreen(): Promise<void> {
  return (there ??= new Promise((done) => {
    if (document.readyState === "complete" || scrollY > 40) return done();
    const end = () => { removeEventListener("load", end); removeEventListener("scroll", end); done(); };
    addEventListener("load", end); addEventListener("scroll", end, { passive: true }); setTimeout(end, 2500);
  }));
}

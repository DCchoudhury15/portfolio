/**
 * Which background the page on screen asks for. A page says so with components/blog/SkyLook.tsx, and the
 * night sky (components/NightSky.tsx) listens, because the sky stays while the pages in front of it change.
 */
export const LOOKS = ["plain", "tech", "travel", "music"] as const;
export type Look = (typeof LOOKS)[number];

let look: Look = "plain";
const heard = new Set<() => void>();

export const isLook = (name: string | null | undefined): name is Look => LOOKS.includes(name as Look);
export const getLook = () => look;
export function setLook(next: Look) {
  if (next === look) return;
  look = next;
  document.documentElement.dataset.sky = next; // for the styles: .sky-dim in globals.css
  heard.forEach((f) => f());
}
/** Calls f whenever the background changes; returns how to stop that. */
export function onLook(f: () => void) {
  heard.add(f);
  return () => { heard.delete(f); };
}

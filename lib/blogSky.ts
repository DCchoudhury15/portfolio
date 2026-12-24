import { getLook, type Look } from "@/lib/skyLook";
import { openNightTrain } from "@/lib/nightTrain";
import type { Scene, SkyNow } from "@/lib/skyScene";
import { openSoundLines } from "@/lib/soundLines";
import { openStarChart, type Star } from "@/lib/starChart";

/**
 * The backgrounds of the blog. All of them are the same night sky; what kind of post it is decides what
 * the sky is seen through: a star chart for tech (lib/starChart.ts), a lake with a night train for travel
 * (lib/nightTrain.ts), lines of sound for music (lib/soundLines.ts). They are drawn into the canvas of the
 * sky, right after it, and fade into each other. Everything else keeps the mountains.
 */

export type BlogSky = ReturnType<typeof openBlogSky>;

const LAND = { plain: 0, tech: 0, travel: 1, music: 1 } as const; // which ones have a land of their own, always in view
const FADE = 0.045; // how fast one background turns into the next

export function openBlogSky(gl: WebGLRenderingContext, stars: Star[], calm: boolean) {
  const made: Partial<Record<Look, Scene>> = {};
  const make = (look: Look) => made[look] ??= look === "tech" ? openStarChart(gl, stars) : look === "travel" ? openNightTrain(gl) : openSoundLines(gl);
  const share: Record<Look, number> = { plain: 0, tech: 0, travel: 0, music: 0 };
  const all = ["tech", "travel", "music"] as const, seen = () => all.filter((l) => share[l] > 0.002);
  const land = () => { let s = 0; for (const l of all) s += LAND[l] * share[l]; return Math.min(1, s); };

  return {
    /** One step further towards the background that the page asks for. */
    step(dt: number) {
      const want = getLook(), k = calm ? 1 : 1 - Math.pow(1 - FADE, dt);
      for (const l of all) { share[l] += ((l === want ? 1 : 0) - share[l]) * k; if (Math.abs((l === want ? 1 : 0) - share[l]) < 0.002) share[l] = l === want ? 1 : 0; }
    },
    /** How far the view is tilted down, 0 to 1: a land of its own is in view all the time. */
    tilt: (scroll: number) => scroll + (1.1 - scroll) * land(),
    /** How much of the mountains is left. */
    mountains: () => 1 - land(),
    draw(now: SkyNow) { for (const l of seen()) make(l).draw(now, share[l], calm); },
    covers: (x: number, y: number) => all.some((l) => share[l] > 0.5 && !!make(l).covers?.(x, y)),
    over: (x: number, y: number) => all.some((l) => share[l] > 0.9 && !!make(l).over?.(x, y)),
    press(x: number, y: number, now: { ms: number; star: number }) { for (const l of all) if (share[l] > 0.9) make(l).press?.(x, y, now); },
  };
}

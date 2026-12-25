"use client";

import { useEffect, useRef, useState } from "react";
import { breather, idle } from "@/lib/breathe";
import type { OwlOptions, Perch } from "@/lib/owlRunner";
import type { Piece } from "@/lib/treeArt";
import { BAND, SMALL, W, WIDE, type Size } from "@/lib/treeSizes";
import OwlSpot from "@/components/OwlSpot";

/**
 * A tall pine down the right side of the page, starting under the hero, and a white horned owl
 * that lives in it. As you scroll, the owl flies down (or back up) to the branch nearest the middle of
 * the screen and perches there.
 *
 * The tree is a spruce seen at night: a ragged near-black silhouette that blends into the dark
 * sky, like the mountains behind the page. It is painted once, then cut into strips so the needles
 * can sway. On
 * phones and tablets the tree and owl are drawn smaller, in a narrow strip at the right edge.
 */

type Grown = { strips: HTMLCanvasElement[]; perches: Perch[] };
type Sent = { pieces: (Omit<Piece, "sheet"> & { picture: ImageBitmap })[]; perches: Perch[] };

/** Puts one piece of the tree where it belongs. */
function place(c: HTMLCanvasElement, p: Omit<Piece, "sheet">) {
  c.className = p.name;
  if (p.name !== "limb") { c.dataset.y = String(p.top); c.dataset.i = String(p.top / BAND); }
  Object.assign(c.style, { left: p.name === "limb" ? `${p.left}px` : "", top: `${p.top}px`, width: `${p.width}px`, height: `${p.height}px` });
  return c;
}

/** Paints the tree in a worker. A browser that cannot do that paints it on the page itself, in small steps. */
async function grow(size: Size, height: number, dpr: number, gone: () => boolean, onStop: (stop: () => void) => void): Promise<Grown | null> {
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && "ImageBitmapRenderingContext" in window) {
    const done = await new Promise<Sent | null>((give) => {
      let worker: Worker;
      try { worker = new Worker(new URL("../lib/treeWorker.ts", import.meta.url), { type: "module" }); } catch { return give(null); }
      const end = (sent: Sent | null) => { worker.terminate(); give(sent); };
      worker.onmessage = (e: MessageEvent<Sent | null>) => end(e.data);
      worker.onerror = () => end(null);
      onStop(() => end(null));
      worker.postMessage({ size, height, dpr });
    });
    if (gone()) return null;
    if (done) return {
      perches: done.perches,
      strips: done.pieces.map(({ picture, ...where }) => {
        const c = place(document.createElement("canvas"), where);
        c.width = picture.width; c.height = picture.height;
        c.getContext("bitmaprenderer")!.transferFromImageBitmap(picture);
        return c;
      }),
    };
  }
  const { growTree } = await import("@/lib/treeArt");
  const tree = await growTree(size, height, dpr, gone, breather());
  return tree && { perches: tree.perches, strips: tree.pieces.map(({ sheet, ...where }) => place(sheet as HTMLCanvasElement, where)) };
}

export default function OwlTree() {
  const [tree, setTree] = useState<{ top: number; height: number; size: Size; strips: HTMLCanvasElement[]; perches: Perch[] } | null>(null);
  const owlRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);

  // Put the tree's strips on the page.
  useEffect(() => {
    const art = artRef.current;
    if (tree && art) art.replaceChildren(...tree.strips);
  }, [tree]);

  // The needles blow in the wind while you scroll: each band sways a little behind the one above,
  // harder the faster you scroll, then settles. The trunk and branches stay still.
  useEffect(() => {
    const root = treeRef.current;
    if (!tree || !root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bands = [...root.querySelectorAll<HTMLElement>(".band")];
    let wind = 0, t = 0, raf = 0, lastY = scrollY, lastT = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      t += dt; wind *= Math.pow(0.25, dt);
      const top = scrollY - tree.top - 200, bottom = scrollY - tree.top + innerHeight + 200;
      for (const el of bands) {
        const y = Number(el.dataset.y), i = Number(el.dataset.i);
        if (y + BAND < top || y > bottom) continue;
        const phase = t * 4.2 - i * 0.55;
        el.style.transform = `translateX(${(-wind * (0.6 + 0.4 * Math.sin(phase)) * 5).toFixed(2)}px) skewX(${(wind * Math.sin(phase + 0.8) * 4).toFixed(2)}deg)`;
      }
      raf = wind > 0.01 ? requestAnimationFrame(step) : 0;
      if (!raf) for (const el of bands) el.style.transform = "";
    };
    const onScroll = () => {
      const dy = Math.abs(scrollY - lastY); lastY = scrollY;
      wind = Math.min(1.4, wind + dy / 260);
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(step); }
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", onScroll); };
  }, [tree]);

  // The tree runs from the bottom of the hero to the end of the page content.
  useEffect(() => {
    const main = document.querySelector("main"), hero = document.querySelector(".hero");
    if (!main) return;
    let last = "", gone = false, open = false, stopOld = () => {};
    const build = async () => {
      if (!open) return;
      const size = innerWidth < 1100 ? SMALL : WIDE;
      const top = Math.round(hero ? hero.getBoundingClientRect().bottom + scrollY : 0);
      const height = Math.round(main.getBoundingClientRect().bottom + scrollY) - top;
      if (height < 400 || `${top}:${height}:${size.k}` === last) return;
      last = `${top}:${height}:${size.k}`;
      // Sharp on high-density screens. When the page has got another length by the time it is ready, a
      // newer tree is on its way.
      const key = last, dpr = Math.min(2, devicePixelRatio || 1);
      stopOld();
      const grown = await grow(size, height, dpr, () => gone || key !== last, (stop) => { stopOld = stop; });
      if (!grown || gone || key !== last) return;
      const { strips: art, perches } = grown;
      setTree({ top, height, size, strips: art, perches });
    };
    // It begins below the first screen, so it waits until that one is there, with its letters (they set
    // how long the page is), or until someone scrolls.
    const begin = () => { if (open || gone) return; open = true; removeEventListener("scroll", begin); build(); };
    const soon = setTimeout(begin, 2500);
    document.fonts.ready.then(() => { if (!gone) idle(begin); });
    addEventListener("scroll", begin, { passive: true });
    const ro = new ResizeObserver(build);
    ro.observe(main);
    addEventListener("resize", build);
    return () => { gone = true; stopOld(); clearTimeout(soon); ro.disconnect(); removeEventListener("scroll", begin); removeEventListener("resize", build); };
  }, []);

  // The owl lives on the branches: it stays put while its branch is comfortably on screen,
  // otherwise it flies to the branch nearest the middle of the screen, swooping out from the tree.
  useEffect(() => {
    const owl = owlRef.current, hit = hitRef.current;
    if (!tree || !owl || !hit || !tree.perches.length) return;
    const tall = tree.size.owl;
    let gone = false, stop = () => {};
    const fly: OwlOptions = {
      owl, hit, size: tall,
      perches: () => tree.perches,
      choose: (perches, current) => {
        const top = scrollY - tree.top, h = innerHeight;
        if (current >= 0) {
          const py = perches[current].y;
          if (py > top + Math.max(h * 0.22, 70 + tall * 1.2) && py < top + h * 0.84) return current;
        }
        const mid = top + h * 0.5 + tall * 0.45; // the branch is at its feet, so the owl itself is in the middle
        let best = 0;
        for (let i = 1; i < perches.length; i++) if (Math.abs(perches[i].y - mid) < Math.abs(perches[best].y - mid)) best = i;
        return best;
      },
      nearby: (perches, current) => {
        const top = scrollY - tree.top, h = innerHeight;
        return perches.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== current && p.y > top + tall * 1.1 && p.y < top + h * 0.9).map(({ i }) => i);
      },
      side: () => -1, // always out over the page, away from the trunk
    };
    import("@/lib/owlRunner").then(({ hatchOwl }) => { if (!gone) stop = hatchOwl(fly).stop; }).catch(() => {});
    return () => { gone = true; stop(); };
  }, [tree]);

  if (!tree) return null;
  return (
    <div className="owl-tree" ref={treeRef} style={{ top: tree.top, height: tree.height, width: Math.round(W * tree.size.k) }} aria-hidden="true">
      <div className="tree-art" ref={artRef} />
      <OwlSpot owlRef={owlRef} hitRef={hitRef} size={tree.size.owl} />
    </div>
  );
}

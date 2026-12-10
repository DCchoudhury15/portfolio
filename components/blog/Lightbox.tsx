"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* Click a photo in a post and it grows from where it sits into the middle of the screen, with
   the page behind it blurred. Click anywhere, press Esc or swipe down to close; arrow keys,
   the side buttons or a sideways swipe go to the next photo. */

const SELECTOR = ".post-body figure img, .post-cover img";

type Shot = { src: string; caption: string; w: number; h: number; el: HTMLImageElement };

/** The largest picture in an <img srcset>, so the big view is sharp. */
function bestSrc(img: HTMLImageElement): string {
  const set = img.getAttribute("srcset");
  if (!set) return img.currentSrc || img.src;
  const last = set.split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean).pop();
  return last ? new URL(last, location.href).href : img.currentSrc || img.src;
}

function shotsOnPage(): Shot[] {
  return [...document.querySelectorAll<HTMLImageElement>(SELECTOR)]
    .filter((img) => !img.closest(".yt"))
    .map((img) => ({
      el: img,
      src: bestSrc(img),
      caption: img.closest("figure")?.querySelector("figcaption")?.textContent ?? "",
      w: img.naturalWidth || img.width,
      h: img.naturalHeight || img.height,
    }));
}

/** Where the photo ends up: as big as fits, in the middle. */
function target(w: number, h: number) {
  const maxW = window.innerWidth * 0.92;
  const maxH = window.innerHeight * (window.innerWidth < 700 ? 0.78 : 0.84);
  const k = Math.min(maxW / w, maxH / h);
  const W = w * k, H = h * k;
  return { left: (window.innerWidth - W) / 2, top: (window.innerHeight - H) / 2 - 16, width: W, height: H };
}

export default function Lightbox() {
  const [shots, setShots] = useState<Shot[]>([]);
  const [i, setI] = useState(-1);
  const [phase, setPhase] = useState<"closed" | "in" | "open" | "out">("closed");
  const img = useRef<HTMLImageElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const shot = i >= 0 ? shots[i] : undefined;

  // Start the big photo exactly over the small one, then let CSS move it to the middle.
  const flipFrom = useCallback((s: Shot) => {
    const el = img.current;
    if (!el) return;
    const r = s.el.getBoundingClientRect();
    const t = target(s.w, s.h);
    el.style.transition = "none";
    el.style.transform = `translate(${r.left - t.left}px, ${r.top - t.top}px) scale(${r.width / t.width}, ${r.height / t.height})`;
    el.getBoundingClientRect(); // apply before animating
    el.style.transition = "";
    requestAnimationFrame(() => { el.style.transform = ""; });
  }, []);

  const open = useCallback((el: HTMLImageElement) => {
    const all = shotsOnPage();
    const k = all.findIndex((s) => s.el === el);
    if (k < 0) return;
    setShots(all);
    setI(k);
    setPhase("in");
  }, []);

  const close = useCallback(() => {
    const el = img.current;
    if (!shot || !el) { setPhase("closed"); setI(-1); return; }
    const r = shot.el.getBoundingClientRect();
    const t = target(shot.w, shot.h);
    setPhase("out");
    el.style.transform = `translate(${r.left - t.left}px, ${r.top - t.top}px) scale(${r.width / t.width}, ${r.height / t.height})`;
    window.setTimeout(() => { setPhase("closed"); setI(-1); }, 320);
  }, [shot]);

  const go = useCallback((d: 1 | -1) => {
    if (shots.length < 2) return;
    setI((k) => (k + d + shots.length) % shots.length);
  }, [shots.length]);

  // Clicks on photos in the post.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLImageElement && t.matches(SELECTOR) && !t.closest(".yt, a")) {
        e.preventDefault();
        open(t);
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);

  // Animate in once the big photo is on screen.
  useEffect(() => {
    if (phase === "in" && shot) {
      flipFrom(shot);
      const t = window.setTimeout(() => setPhase("open"), 340);
      return () => clearTimeout(t);
    }
  }, [phase, shot, flipFrom]);

  // Keyboard, and keep the page still behind the photo.
  useEffect(() => {
    if (phase === "closed") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.classList.add("lightbox-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("lightbox-open");
    };
  }, [phase, close, go]);

  if (!shot || phase === "closed") return null;
  const t = target(shot.w, shot.h);

  return (
    <div
      className={`lightbox ${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label={shot.caption || "Photo"}
      onClick={close}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s) return;
        const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); go(dx < 0 ? 1 : -1); }
        else if (dy > 80) { e.preventDefault(); close(); }
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        key={shot.src}
        className="lightbox-img"
        src={shot.src}
        alt={shot.el.alt}
        style={{ left: t.left, top: t.top, width: t.width, height: t.height }}
      />
      {shot.caption && <p className="lightbox-cap" style={{ top: t.top + t.height + 14 }}>{shot.caption}</p>}
      <button type="button" className="lightbox-close ui" aria-label="Close" onClick={close}>×</button>
      {shots.length > 1 && (
        <>
          <button type="button" className="lightbox-nav prev" aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); go(-1); }}>‹</button>
          <button type="button" className="lightbox-nav next" aria-label="Next photo" onClick={(e) => { e.stopPropagation(); go(1); }}>›</button>
          <span className="lightbox-count ui">{i + 1} / {shots.length}</span>
        </>
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { flowPainting } from "@/lib/flowPainting";
import type { Painting } from "@/lib/paintings";

/**
 * A painting whose paint moves along its own brush strokes. The plain image shows first (and stays if
 * the canvas is unavailable); once the flowing version is drawn it takes over.
 */
export default function LivingPainting({ p, className, alt, speed = 1, eager = false }: { p: Painting; className?: string; alt: string; speed?: number; eager?: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const place = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const im = img.current, box = place.current;
    if (!im || !box) return;
    const [fx, fy] = p.focus.split(" ").map((v) => parseFloat(v) / 100);
    // A new canvas every time: once a canvas is given to a worker, it cannot be given again.
    const cv = document.createElement("canvas");
    cv.className = className ?? ""; cv.style.visibility = "hidden";
    let stop: (() => void) | null = null;
    const start = () => {
      box.replaceChildren(cv);
      stop = flowPainting(cv, im, { focus: [fx, fy], speed, vivid: p.strokes ?? 1 }, (on) => { cv.style.visibility = on ? "" : "hidden"; setLive(on); });
    };
    if (im.complete && im.naturalWidth) start(); else im.addEventListener("load", start, { once: true });
    return () => { im.removeEventListener("load", start); stop?.(); cv.remove(); setLive(false); };
  }, [p, speed, className]);

  return (
    <>
      <picture style={{ display: "contents" }}>
        {p.tall && <source type="image/avif" media="(max-aspect-ratio: 3/5)" srcSet={p.tall} />}
        <source type="image/avif" srcSet={p.src.replace(".jpg", ".avif")} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} className={className} src={p.src} alt={alt} title={alt ? `${p.title}, ${p.artist}, ${p.year}` : undefined}
          loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "low"} decoding="async" style={{ objectPosition: p.focus, visibility: live ? "hidden" : undefined, ...(p.tiny && { background: `url(${p.tiny}) ${p.focus} / cover` }) }} />
      </picture>
      <span ref={place} aria-hidden="true" style={{ display: "contents" }} />
    </>
  );
}

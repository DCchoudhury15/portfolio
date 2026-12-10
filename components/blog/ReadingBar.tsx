"use client";

import { useEffect, useRef } from "react";

/* A thin line along the top of a post that fills as you read, in the post's category colour. */
export default function ReadingBar({ color }: { color: string }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const article = document.querySelector<HTMLElement>(".post-body");
    if (!article || !bar.current) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = article.getBoundingClientRect();
      const total = r.height - window.innerHeight * 0.6;
      const done = Math.min(1, Math.max(0, -r.top / Math.max(1, total)));
      bar.current?.style.setProperty("--p", String(done));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <div ref={bar} className="reading-bar" style={{ ["--c" as string]: color }} aria-hidden="true" />;
}

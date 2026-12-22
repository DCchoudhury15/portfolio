import type { RefObject } from "react";

/** The owl's place on the page: a point at its feet that moves (lib/owlRunner.ts adds the drawing),
    with a button over its body. Only the body takes clicks, not the empty space round it. */
export default function OwlSpot({ owlRef, hitRef, size }: { owlRef: RefObject<HTMLDivElement | null>; hitRef: RefObject<HTMLButtonElement | null>; size: number }) {
  return (
    <div className="owl" ref={owlRef}>
      <button ref={hitRef} className="owl-hit" tabIndex={-1} aria-label="Owl" style={{ left: -0.3 * size, top: -1.12 * size, width: 0.6 * size, height: 1.14 * size }} />
    </div>
  );
}

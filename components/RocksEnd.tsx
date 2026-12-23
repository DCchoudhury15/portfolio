"use client";

import { useEffect, useRef } from "react";

const ext = { target: "_blank", rel: "noopener noreferrer" };

/**
 * The end of the page: a little open water under the last line, in front of the Marble Rocks (drawn by
 * components/NightSky.tsx). In its corner is an "i" that says where the pictures on this page come from.
 */
export default function RocksEnd() {
  const box = useRef<HTMLDetailsElement>(null);
  // It closes like a menu: with a click anywhere else, or with Escape.
  useEffect(() => {
    const onPress = (e: PointerEvent) => { if (box.current?.open && !box.current.contains(e.target as Node)) box.current.open = false; };
    const onKey = (e: KeyboardEvent) => { if (box.current?.open && e.key === "Escape") { box.current.open = false; box.current.querySelector("summary")?.focus(); } };
    addEventListener("pointerdown", onPress); addEventListener("keydown", onKey);
    return () => { removeEventListener("pointerdown", onPress); removeEventListener("keydown", onKey); };
  }, []);
  return (
    <div className="river-end" id="rocks">
      <div className="wrap">
        <details className="credits" ref={box}>
          <summary aria-label="About the pictures on this page">i</summary>
          <div>
            <p>The paintings are by Van Gogh, Whistler, Atkinson Grimshaw, Caspar David Friedrich and Edward Lear, all in the public domain.</p>
            <p>
              The rocks down here are the Marble Rocks near Jabalpur. By day you see them the way Lear painted them in 1882. At night they are drawn from{" "}
              <a href="https://commons.wikimedia.org/wiki/File:Marble_Rocks_Jabalpur.jpg" {...ext}>a photo by Travel Miles With Smiles</a>{" "}
              (<a href="https://creativecommons.org/licenses/by-sa/4.0/" {...ext}>CC BY-SA 4.0</a>).
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}

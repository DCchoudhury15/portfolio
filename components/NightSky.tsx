"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { firstScreen } from "@/lib/firstScreen";

/** The night sky behind every page (lib/nightSky.ts). It is loaded once the first screen is there. */
export default function NightSky() {
  const glRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  // Goes up when the sky has to start again, on new canvases.
  const [fresh, setFresh] = useState(0);

  useEffect(() => {
    let gone = false, stop = () => {};
    firstScreen().then(() => import("@/lib/nightSky")).then(({ openSky }) => {
      if (!gone && glRef.current && ref.current) stop = openSky(glRef.current, ref.current, () => setFresh((n) => n + 1));
    }).catch(() => { if (!gone && document.querySelector(".river-end")) document.documentElement.classList.add("rocks-still"); }); // the plain picture of the rocks
    return () => { gone = true; stop(); };
  }, [fresh]);

  return (
    <Fragment key={fresh}>
      <canvas ref={glRef} className="night-sky" aria-hidden="true" />
      <canvas ref={ref} className="night-sky" aria-hidden="true" />
    </Fragment>
  );
}

"use client";

import { useEffect } from "react";

/* The next visit starts from what this one has fetched, see public/sw.js. This is done when the visit has calmed down. */
export default function NextVisit() {
  useEffect(() => {
    const sw = navigator.serviceWorker, saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (process.env.NODE_ENV !== "production" || !sw || saving) return;
    const t = setTimeout(async () => {
      try {
        await sw.register("/sw.js");
        (await sw.ready).active?.postMessage(performance.getEntriesByType("resource").map((r) => r.name));
      } catch {} // the site works the same without it
    }, 4500);
    return () => clearTimeout(t);
  }, []);
  return null;
}

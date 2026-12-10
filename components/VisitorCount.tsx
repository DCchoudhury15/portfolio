"use client";

import { useEffect, useState } from "react";

/* "1,234 people have visited". The number comes from /api/visitors, which also counts this
   visit (each person once). Shows nothing until it arrives, or if the counter is off. */
export default function VisitorCount({ className = "" }: { className?: string }) {
  const [n, setN] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/visitors", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { visitors: number | null } | null) => {
        if (live && d && typeof d.visitors === "number" && d.visitors > 0) setN(d.visitors);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (n === null) return null;
  return (
    <p className={`visitors ui ${className}`}>
      <span className="visitors-dot" aria-hidden="true" />
      <strong>{n.toLocaleString("en-IN")}</strong> {n === 1 ? "person has" : "people have"} visited this site
    </p>
  );
}

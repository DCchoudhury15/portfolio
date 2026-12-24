"use client";

import { useEffect } from "react";
import { isLook, setLook } from "@/lib/skyLook";

/** Tells the night sky which kind of post is in front of it, so it can show the background that goes with it. */
export default function SkyLook({ category }: { category: string }) {
  useEffect(() => {
    // On localhost ?sky=music shows any of the backgrounds behind any page.
    const asked = process.env.NODE_ENV === "development" ? new URLSearchParams(window.location.search).get("sky") : null;
    const look = asked ?? category;
    setLook(isLook(look) ? look : "plain");
    return () => setLook("plain");
  }, [category]);
  return null;
}

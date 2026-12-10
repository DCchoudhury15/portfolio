"use client";

import { useState } from "react";

/* Shows the video's thumbnail and loads YouTube's player only after a click, so a post with
   videos stays light and YouTube sets no cookies until the reader asks for the video. */
export default function YouTube({ id, title = "YouTube video", caption, className = "post-media" }: { id: string; title?: string; caption?: string; className?: string }) {
  const [on, setOn] = useState(false);
  return (
    <figure className={className}>
      <div className="yt">
        {on ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <button type="button" onClick={() => setOn(true)} aria-label={`Play: ${title}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
            <span className="yt-play" aria-hidden="true" />
          </button>
        )}
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

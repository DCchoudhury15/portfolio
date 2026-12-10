import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Children, isValidElement, type ReactNode } from "react";
import * as runtime from "react/jsx-runtime";
import { evaluate } from "@mdx-js/mdx";
import type { MDXComponents } from "mdx/types";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import rehypePrettyCode from "rehype-pretty-code";
import { imageSize } from "image-size";
import Image from "next/image";
import YouTubePlayer from "@/components/blog/YouTube";
import { mediaPath, spotifyEmbed, youtubeId, type Media as MediaProps } from "@/lib/postFormat";

/* Turns a post's MDX text into React on the server, with the building blocks a post can use:
   markdown images, <Figure>, <Gallery>, <Video>, <YouTube>, <Spotify> and <Note>. */

const PUBLIC = path.join(process.cwd(), "public");

/** Width and height of a picture in public/, so next/image can size and compress it. */
function localSize(src: string): { width: number; height: number } | undefined {
  if (!src.startsWith("/")) return undefined;
  const file = path.join(PUBLIC, decodeURI(src.split("?")[0]));
  if (!file.startsWith(PUBLIC + path.sep)) return undefined;
  try {
    const s = imageSize(fs.readFileSync(file));
    return s.width && s.height ? { width: s.width, height: s.height } : undefined;
  } catch {
    return undefined;
  }
}

type ImgProps = { src: string; alt?: string; caption?: string; wide?: boolean; width?: number; height?: number; sizes?: string };

function Picture({ src, alt = "", width, height, wide, sizes }: ImgProps) {
  const size = width && height ? { width, height } : localSize(src);
  if (!size) {
    // An outside picture with no size given: a plain lazy <img>.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} loading="lazy" decoding="async" />;
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={size.width}
      height={size.height}
      sizes={sizes ?? (wide ? "(max-width: 900px) 100vw, 1100px" : "(max-width: 900px) 100vw, 760px")}
    />
  );
}

function makeComponents(slug: string): MDXComponents {
  const Figure = ({ src, caption, wide, ...rest }: ImgProps) => (
    <figure className={`post-media${wide ? " wide" : ""}`}>
      <Picture src={mediaPath(slug, src)} wide={wide} {...rest} />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );

  // ![alt](./photo.jpg "caption") in markdown.
  const MarkdownImg = (p: { src?: string; alt?: string; title?: string }) =>
    p.src ? <Figure src={p.src} alt={p.alt} caption={p.title} /> : null;

  // A paragraph holding only pictures is unwrapped, so <figure> never ends up inside <p>.
  const Paragraph = ({ children }: { children?: ReactNode }) => {
    const kids = Children.toArray(children).filter((c) => !(typeof c === "string" && !c.trim()));
    if (kids.length && kids.every((c) => isValidElement(c) && c.type === MarkdownImg)) return <>{kids}</>;
    return <p>{children}</p>;
  };

  const Gallery = ({ children, caption }: { children?: ReactNode; caption?: string }) => (
    <figure className="post-media wide gallery">
      <div className="gallery-grid">{children}</div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );

  // loop = a short silent clip that plays by itself like a GIF; otherwise a normal player.
  const Video = ({ src, poster, caption, loop, wide }: { src: string; poster?: string; caption?: string; loop?: boolean; wide?: boolean }) => (
    <figure className={`post-media${wide ? " wide" : ""}`}>
      {loop ? (
        <video src={mediaPath(slug, src)} poster={poster && mediaPath(slug, poster)} autoPlay muted loop playsInline />
      ) : (
        <video src={mediaPath(slug, src)} poster={poster && mediaPath(slug, poster)} controls playsInline preload={poster ? "none" : "metadata"} />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );

  // <YouTube url="https://youtu.be/..." /> or <YouTube id="..." />
  const YouTube = ({ url, id, title, caption }: { url?: string; id?: string; title?: string; caption?: string }) => {
    const vid = id ?? (url ? youtubeId(url) : undefined);
    if (!vid) throw new Error(`<YouTube>: could not find a video id in ${url}`);
    return <YouTubePlayer id={vid} title={title} caption={caption} />;
  };

  // <Spotify url="https://open.spotify.com/track/..." /> with a share link of a track, album, playlist or artist.
  const Spotify = ({ url, caption }: { url: string; caption?: string }) => {
    const e = spotifyEmbed(url);
    if (!e) throw new Error(`<Spotify>: not a Spotify share link: ${url}`);
    return (
      <figure className="post-media">
        <iframe
          className="spotify"
          src={e.src}
          height={e.height}
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          title={`Spotify ${e.type}`}
        />
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    );
  };

  // What the editor writes: a photo, video or YouTube video placed left, right, centre or wide,
  // beside (or above) the paragraph that follows it in the file.
  const Media = ({ kind, side = "center", src, caption, alt, loop }: Omit<MediaProps, "id">) => {
    const cls = `post-media side-${side}`;
    const url = mediaPath(slug, src);
    if (kind === "youtube") {
      const vid = youtubeId(src);
      if (!vid) throw new Error(`<Media>: not a YouTube link: ${src}`);
      return <YouTubePlayer id={vid} title={caption || "YouTube video"} caption={caption} className={cls} />;
    }
    if (kind === "spotify") {
      const e = spotifyEmbed(src);
      if (!e) throw new Error(`<Media>: not a Spotify link: ${src}`);
      return (
        <figure className={cls}>
          <iframe className="spotify" src={e.src} height={e.height} loading="lazy" title={caption || `Spotify ${e.type}`}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    }
    if (kind === "audio") {
      return (
        <figure className={`${cls} audio-card`}>
          <div className="audio-box">
            <span className="audio-icon" aria-hidden="true">♪</span>
            <div>
              {caption && <figcaption>{caption}</figcaption>}
              <audio src={url} controls preload="metadata" aria-label={alt || caption || "Audio"} />
            </div>
          </div>
        </figure>
      );
    }
    const onSide = side === "left" || side === "right";
    return (
      <figure className={cls}>
        {kind === "video" ? (
          loop ? <video src={url} autoPlay muted loop playsInline aria-label={alt || caption} />
            : <video src={url} controls playsInline preload="metadata" aria-label={alt || caption} />
        ) : (
          <Picture src={url} alt={alt ?? caption ?? ""} wide={side === "wide"} sizes={onSide ? "(max-width: 700px) 100vw, 320px" : undefined} />
        )}
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    );
  };

  const Note = ({ children, title }: { children?: ReactNode; title?: string }) => (
    <aside className="post-note">
      {title && <b>{title}</b>}
      {children}
    </aside>
  );

  const A = ({ href = "", children }: { href?: string; children?: ReactNode }) =>
    /^https?:\/\//.test(href) ? <a href={href} target="_blank" rel="noopener">{children}</a> : <a href={href}>{children}</a>;

  return { img: MarkdownImg, p: Paragraph, a: A, Figure, Gallery, Video, YouTube, Spotify, Note, Media };
}

export async function renderPost(slug: string, body: string) {
  const { default: Content } = await evaluate(body, {
    ...runtime,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [rehypeSlug, [rehypePrettyCode, { theme: "vesper", keepBackground: false }]],
  });
  return <Content components={makeComponents(slug)} />;
}

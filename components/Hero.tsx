import LivingPainting from "@/components/LivingPainting";
import { PAINTINGS } from "@/lib/paintings";

const upright = "(max-aspect-ratio: 3/5)";

/**
 * Van Gogh's Starry Night Over the Rhône, flowing slowly behind the hero and fading into the sky. The browser gets the
 * light copy of it and the photo first; the painting itself, the scripts and everything else come after them.
 */
export default function HeroPainting() {
  return (
    <>
      <link rel="preload" as="image" type="image/avif" href="/paintings/hero-first.avif" media={`not all and ${upright}`} fetchPriority="high" />
      <link rel="preload" as="image" type="image/avif" href="/paintings/hero-tall-first.avif" media={upright} fetchPriority="high" />
      <link rel="preload" as="image" type="image/avif" href="/me-540.avif" imageSrcSet={PHOTO.srcSet} imageSizes={PHOTO.sizes} fetchPriority="high" />
      <LivingPainting p={PAINTINGS.hero} className="hero-painting" alt="" speed={0.8} eager />
    </>
  );
}

export const PHOTO = { srcSet: "/me-540.avif 540w, /me-720.avif 720w", sizes: "(max-width: 600px) 180px, clamp(220px, 25vw, 360px)" };

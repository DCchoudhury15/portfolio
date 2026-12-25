import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The styles come inside the page itself, so the first words do not wait for a second trip.
  experimental: { inlineCss: true },
  // The comment box (giscus) runs on giscus.app and loads the blog's colours from this file.
  // Old addresses of posts that were renamed, so links shared earlier still work.
  async redirects() {
    return [
      { source: "/blog/meandering-towards-to-open-source-software", destination: "/blog/meandering-towards-open-source-software", permanent: true },
    ];
  },
  async headers() {
    const keep = (source: string, value: string) => ({ source, headers: [{ key: "Cache-Control", value }] });
    return [
      { source: "/giscus-theme.css", headers: [{ key: "Access-Control-Allow-Origin", value: "https://giscus.app" }] },
      keep("/fonts/:file*", "public, max-age=31536000, immutable"),
      // Pictures and models: kept for a day, then still shown at once while the browser looks for a newer one.
      ...["/paintings/:file*", "/gorge/:file*", "/:file(me.*|owl\\.bin)"].map((s) => keep(s, "public, max-age=86400, stale-while-revalidate=2592000")),
    ];
  },
};

export default nextConfig;

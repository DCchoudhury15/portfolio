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
    return [{ source: "/giscus-theme.css", headers: [{ key: "Access-Control-Allow-Origin", value: "https://giscus.app" }] }];
  },
};

export default nextConfig;

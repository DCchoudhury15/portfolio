import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The comment box (giscus) runs on giscus.app and loads the blog's colours from this file.
  async headers() {
    return [{ source: "/giscus-theme.css", headers: [{ key: "Access-Control-Allow-Origin", value: "https://giscus.app" }] }];
  },
};

export default nextConfig;

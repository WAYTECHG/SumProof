import type { NextConfig } from "next";

// Static export: plain HTML/JS + JSON, ready for free Vercel hosting with no server.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
  devIndicators: false,
};

export default nextConfig;

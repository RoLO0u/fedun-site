import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  serverExternalPackages: ['geoip-lite', 'ffmpeg-static'],
  outputFileTracingIncludes: {
    "/api/sticker-set/encode-webm": ["./node_modules/ffmpeg-static/**/*"],
    "/api/sticker-set/encode-thumbnail": ["./node_modules/ffmpeg-static/**/*"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        port: "",
        pathname: "/**",
      },
    ],
    localPatterns: [
      {
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;

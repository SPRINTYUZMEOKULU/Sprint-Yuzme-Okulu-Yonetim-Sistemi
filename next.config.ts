import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    cpus: 2,
    webpackMemoryOptimizations: true,
    serverActions: { bodySizeLimit: "4mb" }
  },
  serverExternalPackages: ["pdfmake", "unpdf"]
};

export default nextConfig;

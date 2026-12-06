import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  serverExternalPackages: ["pdfmake", "unpdf"]
};

export default nextConfig;

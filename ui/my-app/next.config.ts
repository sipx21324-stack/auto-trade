import type { NextConfig } from "next";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:5000";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: [
    "celorax.com",
    "www.celorax.com",
    "o2trade.atmp.xyz",
    "o2api.atmp.xyz",
    "sipx.ir",
    "www.sipx.ir",
  ],
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${BACKEND_URL}/:path*`,
      },
    ];
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const config: NextConfig = {
  turbopack: { root: __dirname },
  devIndicators: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }];
  },
};

export default config;

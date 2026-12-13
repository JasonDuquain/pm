import type { NextConfig } from "next";

const nextConfig: NextConfig =
  process.env.NODE_ENV === "development"
    ? {
        // The dev server passes API calls on to a running backend.
        rewrites: async () => [
          {
            source: "/api/:path*",
            destination: `${process.env.PM_API_URL ?? "http://127.0.0.1:8000"}/api/:path*`,
          },
        ],
      }
    : {
        output: "export",
        trailingSlash: true,
        images: { unoptimized: true },
      };

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bản build "standalone" giúp image Docker nhẹ và triển khai dễ (node .next/standalone/server.js).
  // Vercel tự đóng gói bản build của Next.js nên không cần standalone ở đó.
  output: process.env.VERCEL ? undefined : "standalone",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enable standalone output only inside container builds so local `npm run start` stays compatible.
  output: process.env.NEXT_STANDALONE === "true" ? "standalone" : undefined,
};

export default nextConfig;

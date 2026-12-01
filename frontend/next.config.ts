import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow both localhost and 127.0.0.1 during Next.js dev mode
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  // Enable standalone output only inside container builds so local `npm run start` stays compatible.
  output: process.env.NEXT_STANDALONE === "true" ? "standalone" : undefined,
};

export default nextConfig;

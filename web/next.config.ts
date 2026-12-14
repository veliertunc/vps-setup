import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The panel shells out to `incus` and ../scripts, so it only ever runs on the VPS node itself.
  poweredByHeader: false,
};

export default nextConfig;

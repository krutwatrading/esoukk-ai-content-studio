import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // Keep tracing inside this app when the repository sits below a workspace
  // that also contains an unrelated package-manager lockfile.
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["@ffmpeg-installer/ffmpeg"],
  outputFileTracingIncludes: {
    "/api/video/edit": ["./node_modules/@ffmpeg-installer/linux-x64/ffmpeg"],
  },
};
export default nextConfig;

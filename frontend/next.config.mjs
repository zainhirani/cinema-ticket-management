/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Standalone output is only needed for the Docker image. It uses symlinks
  // during file tracing that Windows blocks without admin/dev-mode, so it is
  // opt-in via BUILD_STANDALONE (set in docker/web.Dockerfile).
  ...(process.env.BUILD_STANDALONE === 'true' ? { output: 'standalone' } : {}),
};

export default nextConfig;

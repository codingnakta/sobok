import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // Always defined, so production builds can drop the test panel entirely.
  env: {
    NEXT_PUBLIC_TEST_PANEL: process.env.NEXT_PUBLIC_TEST_PANEL ?? '0',
  },
};

export default nextConfig;

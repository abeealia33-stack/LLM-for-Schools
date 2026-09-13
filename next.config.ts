import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    // Logos may be up to 1 MB; leave room for the other settings fields
    serverActions: { bodySizeLimit: '2mb' },
  },
}

export default nextConfig

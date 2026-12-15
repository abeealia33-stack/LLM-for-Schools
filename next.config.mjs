/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Logos may be up to 1 MB; leave room for the other settings fields
    serverActions: { bodySizeLimit: '2mb' },
  },
}

export default nextConfig

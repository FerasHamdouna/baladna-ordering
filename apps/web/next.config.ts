import { networkInterfaces } from 'node:os'
import type { NextConfig } from 'next'

/** This machine's LAN IPv4 addresses: the Wi-Fi IP changes, and a blocked origin never hydrates. */
const lanIps = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a && a.family === 'IPv4' && !a.internal)
  .map((a) => a!.address)

const nextConfig: NextConfig = {
  // The shared workspace package ships TypeScript source.
  transpilePackages: ['@baladna/shared'],
  // Let phones on the same Wi-Fi load the dev server. Extra hosts: `DEV_ORIGINS=a.b.c.d,...`.
  // Private Wi-Fi ranges too: the laptop's IP keeps changing between networks.
  allowedDevOrigins: [
    ...lanIps,
    '10.*.*.*',
    '192.168.*.*',
    '172.*.*.*',
    ...(process.env.DEV_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ],
  // Photos uploaded from the admin in production live on Cloudinary's CDN.
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'res.cloudinary.com' }],
  },
  // Menu photos stored by the API's local storage (`/media/menu/...`) load from the site's own
  // origin, so the same URL works on the server render and on a phone. Cloud URLs are absolute.
  async rewrites() {
    const api = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
    return [{ source: '/media/:path*', destination: `${api}/media/:path*` }]
  },
  turbopack: {
    rules: {
      // Tailwind only processes the global stylesheet; CSS Modules stay plain modules.
      'globals.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default nextConfig

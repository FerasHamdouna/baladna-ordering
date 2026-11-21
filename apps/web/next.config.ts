import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The shared workspace package ships TypeScript source.
  transpilePackages: ['@baladna/shared'],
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

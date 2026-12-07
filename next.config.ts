import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg'],
  // `npm run dev:local` (base de la Mac, :3001) usa otra carpeta para correr a la par de `npm run dev` (:3000).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
}

export default nextConfig

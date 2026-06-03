import path from 'path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

const monorepoRoot = path.resolve(__dirname, '../..');
/** apps/web `.env.local` + monorepo root `.env` */
loadEnvConfig(path.resolve(__dirname));
const { combinedEnv } = loadEnvConfig(monorepoRoot);

function env(key: string): string {
  return combinedEnv[key] ?? process.env[key] ?? '';
}

const apiOrigin = process.env.API_PROXY_TARGET ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@bulk-ads/shared'],
  /** Allow ngrok (and similar) to hit the Next dev server */
  allowedDevOrigins: ['*.ngrok-free.app', '*.ngrok.app', '*.ngrok.io'],
  /** Ensure NEXT_PUBLIC_* from monorepo root reach the client bundle */
  env: {
    NEXT_PUBLIC_FIREBASE_API_KEY: env('NEXT_PUBLIC_FIREBASE_API_KEY'),
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: env('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'),
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: env('NEXT_PUBLIC_FIREBASE_PROJECT_ID'),
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: env('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET'),
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: env('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'),
    NEXT_PUBLIC_FIREBASE_APP_ID: env('NEXT_PUBLIC_FIREBASE_APP_ID'),
    NEXT_PUBLIC_API_URL: env('NEXT_PUBLIC_API_URL'),
    NEXT_PUBLIC_WS_URL: env('NEXT_PUBLIC_WS_URL'),
    NEXT_PUBLIC_FRONTEND_URL: env('NEXT_PUBLIC_FRONTEND_URL'),
    NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID: env('NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID'),
    NEXT_PUBLIC_META_APP_ID: env('META_APP_ID'),
  },
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiOrigin}/api/v1/:path*`,
      },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '500mb',
    },
  },
};

export default nextConfig;

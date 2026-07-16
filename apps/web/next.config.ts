import fs from 'fs';
import path from 'path';
import type { NextConfig } from 'next';

function loadEnvFile(filePath: string): Record<string, string> {
  const env: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return env;
  for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const monorepoRoot = path.resolve(__dirname, '../..');
const combinedEnv = {
  ...loadEnvFile(path.join(monorepoRoot, '.env')),
  ...loadEnvFile(path.resolve(__dirname, '.env.local')),
  ...process.env,
};

for (const key of [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
]) {
  if (!process.env[key] && combinedEnv[key]) {
    process.env[key] = combinedEnv[key];
  }
}

function env(key: string): string {
  return combinedEnv[key] ?? '';
}

const apiOrigin = process.env.API_PROXY_TARGET ?? 'http://localhost:4000';
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

const nextConfig: NextConfig = {
  output: 'standalone',
  basePath: basePath || undefined,
  assetPrefix: basePath || undefined,
  transpilePackages: ['@bulk-ads/shared'],
  allowedDevOrigins: ['*.ngrok-free.app', '*.ngrok.app', '*.ngrok.io'],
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
    NEXT_PUBLIC_BASE_PATH: env('NEXT_PUBLIC_BASE_PATH'),
    NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID: env('NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID'),
    NEXT_PUBLIC_FIREBASE_AUTH_REDIRECT_URI: env('NEXT_PUBLIC_FIREBASE_AUTH_REDIRECT_URI'),
    NEXT_PUBLIC_META_APP_ID: env('META_APP_ID'),
    NEXT_PUBLIC_SUPABASE_URL: env('NEXT_PUBLIC_SUPABASE_URL'),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  },
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiOrigin}/api/v1/:path*`,
      },
      // Exact path — socket.io polls /socket.io?EIO=… (no extra segment)
      {
        source: '/socket.io',
        destination: `${apiOrigin}/socket.io/`,
      },
      {
        source: '/socket.io/',
        destination: `${apiOrigin}/socket.io/`,
      },
      {
        source: '/socket.io/:path*',
        destination: `${apiOrigin}/socket.io/:path*`,
      },
    ];
  },
  experimental: {
    // Creative bulk uploads (videos up to 2 GB × many files) need long proxy windows.
    // Default 30s and previous 120s both cause aborts on large folders.
    proxyTimeout: 3_600_000,
    serverActions: {
      // Not used by XHR multipart uploads, but keep elevated for any server actions.
      bodySizeLimit: '2gb',
    },
  },
};

export default nextConfig;

/**
 * Prefix a path with NEXT_PUBLIC_BASE_PATH (e.g. /app on VPS).
 * Use for Next.js App Router API routes and client navigations that bypass the router.
 */
export function appPath(path: string): string {
  const base = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '');
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (!base) return normalized;
  if (normalized === base || normalized.startsWith(`${base}/`)) return normalized;
  return `${base}${normalized}`;
}

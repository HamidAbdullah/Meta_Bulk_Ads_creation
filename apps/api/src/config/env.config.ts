import { existsSync } from 'fs';
import { resolve } from 'path';

function findMonorepoRoot(startDir: string): string | null {
  let dir = startDir;
  for (let i = 0; i < 10; i++) {
    if (existsSync(resolve(dir, 'pnpm-workspace.yaml'))) {
      return dir;
    }
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Load monorepo root .env first, then apps/api/.env (local overrides root).
 * Walks up from this file so it works in src/ (watch) and dist/ (prod).
 */
export function envFilePaths(): string[] {
  const root = findMonorepoRoot(__dirname);
  const paths: string[] = [];

  if (root) {
    const rootEnv = resolve(root, '.env');
    if (existsSync(rootEnv)) paths.push(rootEnv);
    const apiEnv = resolve(root, 'apps/api/.env');
    if (existsSync(apiEnv)) paths.push(apiEnv);
  }

  if (paths.length === 0) {
    const cwdEnv = resolve(process.cwd(), '.env');
    if (existsSync(cwdEnv)) paths.push(cwdEnv);
    const parentEnv = resolve(process.cwd(), '../../.env');
    if (existsSync(parentEnv)) paths.push(parentEnv);
  }

  return paths;
}

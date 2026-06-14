import { config } from 'dotenv';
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

/** Load monorepo root .env, then apps/api/.env (local overrides root). */
export function loadMonorepoEnv(fromDir = __dirname): void {
  const root = findMonorepoRoot(resolve(fromDir));
  if (!root) return;

  const rootEnv = resolve(root, '.env');
  if (existsSync(rootEnv)) config({ path: rootEnv });

  const apiEnv = resolve(root, 'apps/api/.env');
  if (existsSync(apiEnv)) config({ path: apiEnv, override: true });
}

loadMonorepoEnv();

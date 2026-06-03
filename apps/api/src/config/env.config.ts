import { resolve } from 'path';

/** Load monorepo root .env first, then apps/api/.env (local overrides root). */
export function envFilePaths(): string[] {
  const cwd = process.cwd();
  return [resolve(cwd, '../../.env'), resolve(cwd, '.env')];
}

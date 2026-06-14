import { loadMonorepoEnv } from './prisma/load-env';
import { defineConfig } from 'prisma/config';

loadMonorepoEnv(__dirname);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'ts-node prisma/seed.ts',
  },
});

import { config } from 'dotenv';
import { envFilePaths } from './config/env.config';

for (const path of envFilePaths()) {
  config({ path, override: true });
}

import { envFilePaths } from './config/env.config';
import { config as loadDotenv } from 'dotenv';

if (process.env.NODE_ENV !== 'production') {
  for (const path of envFilePaths()) {
    loadDotenv({ path, override: true });
  }
}

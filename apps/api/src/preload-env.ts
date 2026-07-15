import { envFilePaths } from './config/env.config';

if (process.env.NODE_ENV !== 'production') {
  const { config } = require('dotenv') as typeof import('dotenv');
  for (const path of envFilePaths()) {
    config({ path, override: true });
  }
}

import { existsSync, mkdirSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { diskStorage, type Options } from 'multer';
import { UPLOAD_LIMITS } from '@bulk-ads/shared';

/** Temp root for streaming multipart uploads (never held in RAM). */
export function getUploadTempRoot(): string {
  const configured = process.env.UPLOAD_TEMP_PATH?.trim();
  const root = configured
    ? path.resolve(configured)
    : path.join(os.tmpdir(), 'bulk-ads-uploads');
  if (!existsSync(root)) {
    mkdirSync(root, { recursive: true });
  }
  return root;
}

/**
 * Multer streams each file to disk. Absolute per-file ceiling is 2 GB;
 * image jobs enforce the 100 MB cap after upload using media type.
 */
export function createCreativeUploadMulterOptions(): Options {
  const tempRoot = getUploadTempRoot();

  return {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        cb(null, tempRoot);
      },
      filename: (_req, file, cb) => {
        const safe = file.originalname.replace(/\\/g, '/').replace(/^\/+/, '');
        const flat = safe.replace(/\//g, '__');
        cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${flat}`);
      },
    }),
    limits: {
      fileSize: UPLOAD_LIMITS.ABSOLUTE_MAX_FILE_BYTES,
      files: UPLOAD_LIMITS.ABSOLUTE_MAX_FILES,
      fields: 100_000,
      fieldSize: UPLOAD_LIMITS.FIELD_SIZE_BYTES,
      parts: 100_000 + UPLOAD_LIMITS.ABSOLUTE_MAX_FILES,
    },
  };
}

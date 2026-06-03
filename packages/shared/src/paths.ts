import { REQUIRED_FOLDERS, CREATIVE_FOLDERS } from './constants';
import type { CreativeFolderKey } from './types';
import { isImageFile } from './validation';

/** Normalize folder segment: 1080x1080 → 1080X1080 */
export function normalizeFolderName(segment: string): CreativeFolderKey | null {
  const key = segment.trim().toUpperCase();
  return REQUIRED_FOLDERS.includes(key as CreativeFolderKey) ? (key as CreativeFolderKey) : null;
}

/**
 * Parse uploaded file path. Supports:
 * - 1080X1080/001.jpg
 * - Casuals/1080x1080/001.jpg
 * - MainFolder/1080X1920/002.png
 */
export function parseUploadFilePath(inputPath: string): {
  folder: CreativeFolderKey;
  filename: string;
  relativePath: string;
} | null {
  const relativePath = inputPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const filename = parts[parts.length - 1]!;
  if (!isImageFile(filename)) return null;

  for (let i = parts.length - 2; i >= 0; i--) {
    const folder = normalizeFolderName(parts[i]!);
    if (folder) {
      return { folder, filename, relativePath };
    }
  }
  return null;
}

/** Prefer explicit relativePaths from the client when multer strips folder prefixes. */
export function resolveUploadRelativePaths(
  files: { originalname: string }[],
  pathOverrides?: string[],
): string[] {
  return files.map((file, i) => {
    const override = pathOverrides?.[i]?.replace(/\\/g, '/').replace(/^\/+/, '');
    const original = file.originalname.replace(/\\/g, '/').replace(/^\/+/, '');
    return override || original;
  });
}

export function collectFolderFilesFromPaths(relativePaths: string[]): {
  folderFiles: Record<CreativeFolderKey, string[]>;
  pathMap: Record<string, string>;
} {
  const folderFiles = Object.fromEntries(
    REQUIRED_FOLDERS.map((f) => [f, [] as string[]]),
  ) as Record<CreativeFolderKey, string[]>;
  const pathMap: Record<string, string> = {};

  for (const rel of relativePaths) {
    const parsed = parseUploadFilePath(rel);
    if (!parsed) continue;
    folderFiles[parsed.folder].push(parsed.filename);
    pathMap[`${parsed.folder}/${parsed.filename}`] = parsed.relativePath;
  }

  return { folderFiles, pathMap };
}

export function folderKeyToAssetType(folder: CreativeFolderKey): 'SQUARE' | 'STORY' | 'LANDSCAPE' {
  switch (folder) {
    case CREATIVE_FOLDERS.SQUARE:
      return 'SQUARE';
    case CREATIVE_FOLDERS.STORY:
      return 'STORY';
    default:
      return 'LANDSCAPE';
  }
}

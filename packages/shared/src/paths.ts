import { REQUIRED_FOLDERS, CREATIVE_FOLDERS, FOLDER_ALIASES, MEDIA_TYPES } from './constants';
import type { MediaTypeKey } from './constants';
import type { CreativeFolderKey } from './types';
import { isMediaFileForType } from './media-files';

/**
 * Normalize folder segment to a canonical CreativeFolderKey.
 * Accepts size folders (1080x1080) or names (square / vertical / horizontal).
 */
export function normalizeFolderName(segment: string): CreativeFolderKey | null {
  const key = segment
    .trim()
    .replace(/[×✕✖ｘ]/gi, 'X')
    .replace(/[_.\s-]+/g, '')
    .toUpperCase();
  return FOLDER_ALIASES[key] ?? null;
}

export type ParseUploadFilePathOptions = {
  mediaType?: MediaTypeKey;
};

/**
 * Parse uploaded file path. Supports size or name folders, and optional parent folders:
 * - 1080X1080/001.jpg
 * - square/001.jpg
 * - Casuals/vertical/001.mp4
 * - MainFolder/1080X1920/002.png
 */
export function parseUploadFilePath(
  inputPath: string,
  options: ParseUploadFilePathOptions = {},
): {
  folder: CreativeFolderKey;
  filename: string;
  relativePath: string;
} | null {
  const mediaType = options.mediaType ?? MEDIA_TYPES.IMAGE;
  const relativePath = inputPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const filename = parts[parts.length - 1]!;
  if (!isMediaFileForType(filename, mediaType)) return null;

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

export function collectFolderFilesFromPaths(
  relativePaths: string[],
  options: ParseUploadFilePathOptions = {},
): {
  folderFiles: Record<CreativeFolderKey, string[]>;
  pathMap: Record<string, string>;
} {
  const folderFiles = Object.fromEntries(
    REQUIRED_FOLDERS.map((f) => [f, [] as string[]]),
  ) as Record<CreativeFolderKey, string[]>;
  const pathMap: Record<string, string> = {};

  for (const rel of relativePaths) {
    const parsed = parseUploadFilePath(rel, options);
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

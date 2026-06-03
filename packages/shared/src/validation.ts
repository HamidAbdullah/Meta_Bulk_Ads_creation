import { CREATIVE_FOLDERS, IMAGE_EXTENSIONS, REQUIRED_FOLDERS } from './constants';
import type {
  CreativeFolderKey,
  CreativeGroupDefinition,
  CreativeValidationItem,
  UnreadableAssetRef,
  ValidationIssue,
  ValidationReport,
} from './types';

const INDEX_PATTERN = /^(\d+)\.(jpg|jpeg|png|webp)$/i;

export function parseCreativeIndex(filename: string): string | null {
  const match = filename.match(INDEX_PATTERN);
  return match ? match[1].padStart(3, '0') : null;
}

export function isImageFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Verify buffer looks like a readable JPEG, PNG, or WebP (no pixel-dimension checks). */
export function hasReadableImageHeader(buffer: Uint8Array | null | undefined): boolean {
  if (!buffer || buffer.length < 12) return false;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;

  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true;
  }

  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return true;
  }

  return false;
}

export function groupCreativesByIndex(
  folderFiles: Record<string, string[]>,
  pathMap?: Record<string, string>,
): CreativeGroupDefinition[] {
  const groups = new Map<string, CreativeGroupDefinition>();

  for (const folder of REQUIRED_FOLDERS) {
    const files = folderFiles[folder] ?? [];
    for (const filename of files) {
      if (!isImageFile(filename)) continue;
      const index = parseCreativeIndex(filename);
      if (!index) continue;

      if (!groups.has(index)) {
        groups.set(index, { index, assets: {} });
      }
      const group = groups.get(index)!;
      const key = `${folder}/${filename}`;
      group.assets[folder as CreativeFolderKey] = {
        folder: folder as CreativeFolderKey,
        filename,
        path: pathMap?.[key] ?? `${folder}/${filename}`,
      };
    }
  }

  return Array.from(groups.values()).sort((a, b) => a.index.localeCompare(b.index));
}

export function buildValidationReport(
  folderFiles: Record<string, string[]>,
  unreadableAssets: UnreadableAssetRef[] = [],
): ValidationReport {
  const missingFolders = REQUIRED_FOLDERS.filter((f) => !folderFiles[f]?.length);
  const issues: ValidationIssue[] = [];
  const creatives: CreativeValidationItem[] = [];

  if (missingFolders.length > 0) {
    issues.push({
      creativeIndex: '*',
      code: 'MISSING_FOLDERS',
      message: `Missing required folders: ${missingFolders.join(', ')}. Folder names define placement (Square, Story, Landscape). Names are case-insensitive (e.g. 1080x1080 works).`,
      missingFolders: missingFolders as CreativeFolderKey[],
    });
  }

  for (const folder of REQUIRED_FOLDERS) {
    const filenameCounts = new Map<string, number>();

    for (const file of folderFiles[folder] ?? []) {
      if (!isImageFile(file)) {
        issues.push({
          creativeIndex: '*',
          code: 'UNSUPPORTED_FORMAT',
          message: `Unsupported file format in ${folder}: ${file}. Use ${IMAGE_EXTENSIONS.join(', ')}.`,
        });
        continue;
      }

      if (!parseCreativeIndex(file)) {
        issues.push({
          creativeIndex: '*',
          code: 'INVALID_FILENAME',
          message: `Invalid filename in ${folder}: ${file}. Use index format like 001.jpg, 002.png.`,
        });
        continue;
      }

      filenameCounts.set(file, (filenameCounts.get(file) ?? 0) + 1);
    }

    for (const [file, count] of filenameCounts) {
      if (count > 1) {
        issues.push({
          creativeIndex: parseCreativeIndex(file) ?? '*',
          code: 'DUPLICATE_FILE',
          message: `Duplicate file in ${folder}: ${file}`,
        });
      }
    }
  }

  const indexCounts = new Map<string, number>();

  for (const folder of REQUIRED_FOLDERS) {
    for (const file of folderFiles[folder] ?? []) {
      const idx = parseCreativeIndex(file);
      if (idx) {
        indexCounts.set(idx, (indexCounts.get(idx) ?? 0) + 1);
      }
    }
  }

  for (const [idx, count] of indexCounts) {
    if (count > REQUIRED_FOLDERS.length) {
      issues.push({
        creativeIndex: idx,
        code: 'DUPLICATE_INDEX',
        message: `Duplicate index ${idx} detected across folders`,
      });
    }
  }

  const groups = groupCreativesByIndex(folderFiles);
  const unreadableByIndex = new Map(
    unreadableAssets.map((u) => [`${u.index}:${u.folder}`, u] as const),
  );

  for (const group of groups) {
    const creativeIssues: string[] = [];
    const missing: CreativeFolderKey[] = [];

    for (const folder of REQUIRED_FOLDERS) {
      if (!group.assets[folder as CreativeFolderKey]) {
        missing.push(folder as CreativeFolderKey);
        creativeIssues.push(`Missing ${folder} asset`);
      } else if (unreadableByIndex.has(`${group.index}:${folder}`)) {
        const ref = unreadableByIndex.get(`${group.index}:${folder}`)!;
        creativeIssues.push(`Unreadable file in ${ref.folder}: ${ref.filename}`);
        issues.push({
          creativeIndex: group.index,
          code: 'UNREADABLE_FILE',
          message: `Unreadable image in ${ref.folder}: ${ref.filename}`,
        });
      }
    }

    if (missing.length > 0) {
      issues.push({
        creativeIndex: group.index,
        code: 'MISSING_ASSETS',
        message: `Creative ${group.index} missing assets in required folders`,
        missingFolders: missing,
      });
    }

    creatives.push({
      index: group.index,
      valid: creativeIssues.length === 0 && missing.length === 0,
      issues: creativeIssues,
      assets: Object.fromEntries(
        Object.entries(group.assets).map(([k, v]) => [k, { filename: v!.filename }]),
      ),
    });
  }

  const validCount = creatives.filter((c) => c.valid).length;

  return {
    valid: issues.length === 0 && missingFolders.length === 0 && validCount === creatives.length,
    totalCreatives: creatives.length,
    validCount,
    invalidCount: creatives.length - validCount,
    issues,
    creatives,
  };
}

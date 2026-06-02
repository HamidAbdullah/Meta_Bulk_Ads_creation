import {
  CREATIVE_DIMENSIONS,
  CREATIVE_FOLDERS,
  IMAGE_EXTENSIONS,
  REQUIRED_FOLDERS,
} from './constants';
import type {
  CreativeFolderKey,
  CreativeGroupDefinition,
  CreativeValidationItem,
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

export function groupCreativesByIndex(
  folderFiles: Record<string, string[]>,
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
      group.assets[folder as CreativeFolderKey] = {
        folder: folder as CreativeFolderKey,
        filename,
        path: `${folder}/${filename}`,
      };
    }
  }

  return Array.from(groups.values()).sort((a, b) => a.index.localeCompare(b.index));
}

export function buildValidationReport(
  folderFiles: Record<string, string[]>,
  dimensionChecks?: Record<string, Partial<Record<CreativeFolderKey, { width: number; height: number; valid: boolean }>>>,
): ValidationReport {
  const missingFolders = REQUIRED_FOLDERS.filter((f) => !folderFiles[f]?.length);
  const issues: ValidationIssue[] = [];
  const creatives: CreativeValidationItem[] = [];

  if (missingFolders.length > 0) {
    issues.push({
      creativeIndex: '*',
      code: 'MISSING_FOLDERS',
      message: `Missing required folders: ${missingFolders.join(', ')}`,
      missingFolders: missingFolders as CreativeFolderKey[],
    });
  }

  const allIndexes = new Set<string>();
  const indexCounts = new Map<string, number>();

  for (const folder of REQUIRED_FOLDERS) {
    for (const file of folderFiles[folder] ?? []) {
      const idx = parseCreativeIndex(file);
      if (idx) {
        allIndexes.add(idx);
        indexCounts.set(idx, (indexCounts.get(idx) ?? 0) + 1);
      }
    }
  }

  for (const [idx, count] of indexCounts) {
    if (count > REQUIRED_FOLDERS.length) {
      issues.push({
        creativeIndex: idx,
        code: 'DUPLICATE_INDEX',
        message: `Duplicate index detected across folders`,
      });
    }
  }

  const groups = groupCreativesByIndex(folderFiles);

  for (const group of groups) {
    const creativeIssues: string[] = [];
    const missing: CreativeFolderKey[] = [];

    for (const folder of REQUIRED_FOLDERS) {
      if (!group.assets[folder as CreativeFolderKey]) {
        missing.push(folder as CreativeFolderKey);
        creativeIssues.push(`Missing ${folder} asset`);
      }
    }

    if (missing.length > 0) {
      issues.push({
        creativeIndex: group.index,
        code: 'MISSING_ASSETS',
        message: `Creative ${group.index} missing assets`,
        missingFolders: missing,
      });
    }

    const dims = dimensionChecks?.[group.index];
    if (dims) {
      for (const folder of REQUIRED_FOLDERS) {
        const check = dims[folder as CreativeFolderKey];
        if (check && !check.valid) {
          const expected = CREATIVE_DIMENSIONS[folder as keyof typeof CREATIVE_DIMENSIONS];
          creativeIssues.push(
            `Invalid ${folder} dimensions (expected ${expected.width}x${expected.height})`,
          );
        }
      }
    }

    creatives.push({
      index: group.index,
      valid: creativeIssues.length === 0 && missing.length === 0,
      issues: creativeIssues,
      assets: Object.fromEntries(
        Object.entries(group.assets).map(([k, v]) => [
          k,
          {
            filename: v!.filename,
            width: dims?.[k as CreativeFolderKey]?.width,
            height: dims?.[k as CreativeFolderKey]?.height,
          },
        ]),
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

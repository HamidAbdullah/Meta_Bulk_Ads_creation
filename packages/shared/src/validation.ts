import {
  CREATIVE_FOLDERS,
  MEDIA_TYPES,
  REQUIRED_FOLDERS,
  type MediaTypeKey,
} from './constants';
import {
  creativeIndexExamples,
  extensionsForMediaType,
  isMediaFileForType,
  parseCreativeIndex,
} from './media-files';
import {
  PLACEMENT_LABELS,
  buildFolderLevelPlacementMapping,
  recommendationForMissingFolders,
  resolveAllPlacements,
  type IndexSourceMap,
} from './placement-fallback';
import type {
  CreativeFolderKey,
  CreativeGroupDefinition,
  CreativeValidationItem,
  UnreadableAssetRef,
  ValidationIssue,
  ValidationReport,
  ValidationStatus,
  ValidationWarning,
} from './types';

export type MediaValidationOptions = {
  mediaType?: MediaTypeKey;
};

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

/** Basic container checks for mp4/mov (ftyp) and webm (EBML). */
export function hasReadableVideoHeader(buffer: Uint8Array | null | undefined): boolean {
  if (!buffer || buffer.length < 12) return false;

  // ISO BMFF (mp4 / mov / m4v): ....ftyp
  if (
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    return true;
  }

  // EBML / WebM
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return true;
  }

  return false;
}

export function hasReadableMediaHeader(
  buffer: Uint8Array | null | undefined,
  mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
): boolean {
  return mediaType === MEDIA_TYPES.VIDEO
    ? hasReadableVideoHeader(buffer)
    : hasReadableImageHeader(buffer);
}

function emptyFolderFiles(): Record<CreativeFolderKey, string[]> {
  return Object.fromEntries(REQUIRED_FOLDERS.map((f) => [f, [] as string[]])) as Record<
    CreativeFolderKey,
    string[]
  >;
}

function normalizeFolderFiles(
  folderFiles: Record<string, string[]>,
): Record<CreativeFolderKey, string[]> {
  const normalized = emptyFolderFiles();
  for (const folder of REQUIRED_FOLDERS) {
    normalized[folder] = [...(folderFiles[folder] ?? [])];
  }
  return normalized;
}

function unreadableKey(index: string, folder: CreativeFolderKey, filename: string): string {
  return `${index}:${folder}:${filename}`;
}

function mediaNoun(mediaType: MediaTypeKey): string {
  return mediaType === MEDIA_TYPES.VIDEO ? 'video' : 'image';
}

/**
 * Build per-index source maps from uploaded folder files, excluding unreadable assets.
 */
export function buildIndexSourceMaps(
  folderFiles: Record<string, string[]>,
  pathMap?: Record<string, string>,
  unreadableAssets: UnreadableAssetRef[] = [],
  options: MediaValidationOptions = {},
): {
  byIndex: Map<string, IndexSourceMap>;
  folderImageCounts: Record<CreativeFolderKey, number>;
  issues: ValidationIssue[];
  warnings: ValidationWarning[];
} {
  const mediaType = options.mediaType ?? MEDIA_TYPES.IMAGE;
  const allowedExt = extensionsForMediaType(mediaType);
  const noun = mediaNoun(mediaType);
  const files = normalizeFolderFiles(folderFiles);
  const unreadable = new Set(
    unreadableAssets.map((u) => unreadableKey(u.index, u.folder, u.filename)),
  );
  const issues: ValidationIssue[] = [];
  const warnings: ValidationWarning[] = [];
  const byIndex = new Map<string, IndexSourceMap>();
  const folderImageCounts = emptyFolderFiles() as unknown as Record<CreativeFolderKey, number>;
  for (const folder of REQUIRED_FOLDERS) folderImageCounts[folder] = 0;

  for (const folder of REQUIRED_FOLDERS) {
    const filenameCounts = new Map<string, number>();

    for (const filename of files[folder]) {
      if (!isMediaFileForType(filename, mediaType)) {
        issues.push({
          creativeIndex: '*',
          code: 'UNSUPPORTED_FORMAT',
          message: `Unsupported file format in ${folder}: ${filename}. Use ${allowedExt.join(', ')}.`,
        });
        continue;
      }

      const index = parseCreativeIndex(filename, mediaType);
      if (!index) {
        issues.push({
          creativeIndex: '*',
          code: 'INVALID_FILENAME',
          message: `Invalid filename in ${folder}: ${filename}. Use index format like ${creativeIndexExamples(mediaType)}.`,
        });
        continue;
      }

      filenameCounts.set(filename, (filenameCounts.get(filename) ?? 0) + 1);

      if (unreadable.has(unreadableKey(index, folder, filename))) {
        issues.push({
          creativeIndex: index,
          code: 'UNREADABLE_FILE',
          message: `Unreadable ${noun} in ${folder}: ${filename}`,
        });
        continue;
      }

      // First occurrence wins for duplicates
      if (filenameCounts.get(filename)! > 1) continue;

      const existing = byIndex.get(index) ?? {};
      if (!existing[folder]) {
        existing[folder] = {
          folder,
          filename,
          path: pathMap?.[`${folder}/${filename}`] ?? `${folder}/${filename}`,
        };
        byIndex.set(index, existing);
        folderImageCounts[folder] += 1;
      }
    }

    for (const [filename, count] of filenameCounts) {
      if (count > 1) {
        warnings.push({
          code: 'DUPLICATE_FILE',
          message: `Duplicate file in ${folder}: ${filename} (${count} copies). Using the first occurrence.`,
          creativeIndex: parseCreativeIndex(filename, mediaType) ?? '*',
          targetFolder: folder,
        });
      }
    }
  }

  return { byIndex, folderImageCounts, issues, warnings };
}

/**
 * Group creatives by index and fill Square / Vertical / Horizontal via placement fallbacks.
 * Creatives = union of all valid indexes (never discard); each group gets all three placements
 * whenever at least one source file exists for that index.
 */
export function groupCreativesByIndex(
  folderFiles: Record<string, string[]>,
  pathMap?: Record<string, string>,
  unreadableAssets: UnreadableAssetRef[] = [],
  options: MediaValidationOptions = {},
): CreativeGroupDefinition[] {
  const { byIndex } = buildIndexSourceMaps(folderFiles, pathMap, unreadableAssets, options);
  const groups: CreativeGroupDefinition[] = [];

  for (const index of Array.from(byIndex.keys()).sort((a, b) => a.localeCompare(b))) {
    const sources = byIndex.get(index)!;
    const resolved = resolveAllPlacements(sources);
    const assets: CreativeGroupDefinition['assets'] = {};

    for (const placement of REQUIRED_FOLDERS) {
      const entry = resolved[placement];
      if (!entry) continue;
      assets[placement] = {
        folder: placement,
        filename: entry.source.filename,
        path: entry.source.path,
        sourceFolder: entry.source.folder,
        isFallback: entry.isFallback,
      };
    }

    if (Object.keys(assets).length > 0) {
      groups.push({ index, assets });
    }
  }

  return groups;
}

function deriveStatus(params: {
  validCount: number;
  errorCount: number;
  warningCount: number;
}): ValidationStatus {
  if (params.validCount === 0) return 'INVALID';
  if (params.errorCount > 0 || params.warningCount > 0) return 'VALID_WITH_WARNINGS';
  return 'VALID';
}

export function buildValidationReport(
  folderFiles: Record<string, string[]>,
  unreadableAssets: UnreadableAssetRef[] = [],
  pathMap?: Record<string, string>,
  options: MediaValidationOptions = {},
): ValidationReport {
  const mediaType = options.mediaType ?? MEDIA_TYPES.IMAGE;
  const noun = mediaNoun(mediaType);
  const files = normalizeFolderFiles(folderFiles);
  const { byIndex, folderImageCounts, issues, warnings } = buildIndexSourceMaps(
    files,
    pathMap,
    unreadableAssets,
    options,
  );

  const missingFolders = REQUIRED_FOLDERS.filter((f) => folderImageCounts[f] === 0);
  const placementMapping = buildFolderLevelPlacementMapping(folderImageCounts);

  for (const folder of missingFolders) {
    const entry = placementMapping.find((m) => m.placement === folder);
    const fallbackLabel = entry?.sourceLabel ?? 'available';
    warnings.push({
      code: 'MISSING_FOLDER',
      message: entry?.sourceFolder
        ? `${PLACEMENT_LABELS[folder]} folder missing. ${PLACEMENT_LABELS[folder]} placements will use ${fallbackLabel} ${noun}s. Meta performance may decrease.`
        : `${PLACEMENT_LABELS[folder]} folder missing (${folder}).`,
      missingFolders: [folder],
      targetFolder: folder,
      sourceFolder: entry?.sourceFolder ?? undefined,
    });
  }

  const creatives: CreativeValidationItem[] = [];
  const indexes = Array.from(byIndex.keys()).sort((a, b) => a.localeCompare(b));

  for (const index of indexes) {
    const sources = byIndex.get(index)!;
    const resolved = resolveAllPlacements(sources);
    const creativeWarnings: string[] = [];
    const creativeIssues: string[] = [];
    const assets: CreativeValidationItem['assets'] = {};

    for (const placement of REQUIRED_FOLDERS) {
      const entry = resolved[placement];
      if (!entry) {
        creativeIssues.push(`Could not resolve ${PLACEMENT_LABELS[placement]} placement`);
        continue;
      }

      assets[placement] = {
        filename: entry.source.filename,
        sourceFolder: entry.source.folder,
        isFallback: entry.isFallback,
      };

      if (entry.isFallback) {
        creativeWarnings.push(
          `${PLACEMENT_LABELS[placement]} using ${PLACEMENT_LABELS[entry.source.folder]} (${entry.source.filename}) as fallback`,
        );
      }
    }

    for (const folder of REQUIRED_FOLDERS) {
      if (folderImageCounts[folder] > 0 && !sources[folder]) {
        const fallback = resolved[folder];
        const sourceLabel = fallback
          ? PLACEMENT_LABELS[fallback.source.folder]
          : `available ${noun}s`;
        warnings.push({
          code: 'MISSING_INDEX_ASSET',
          message: `Creative ${index}: missing ${noun} in ${PLACEMENT_LABELS[folder]} folder — using ${sourceLabel} fallback.`,
          creativeIndex: index,
          targetFolder: folder,
          sourceFolder: fallback?.source.folder,
        });
      }
    }

    const valid = Object.keys(assets).length === REQUIRED_FOLDERS.length;
    creatives.push({
      index,
      valid,
      issues: creativeIssues,
      warnings: creativeWarnings,
      assets,
    });
  }

  if (indexes.length === 0) {
    issues.push({
      creativeIndex: '*',
      code: 'NO_VALID_IMAGES',
      message: `No valid ${noun}s found. Upload at least one indexed ${noun} (e.g. ${creativeIndexExamples(mediaType)}) in Square, Vertical, or Horizontal folders.`,
    });
  }

  const validCount = creatives.filter((c) => c.valid).length;
  const recommendations = recommendationForMissingFolders(
    missingFolders,
    placementMapping,
    noun === 'video' ? 'video' : 'image',
  );

  // Deduplicate fallback warnings per creative+placement (MISSING_INDEX_ASSET + PLACEMENT_FALLBACK)
  const uniqueWarnings = dedupeWarnings(warnings);

  const status = deriveStatus({
    validCount,
    errorCount: issues.length,
    warningCount: uniqueWarnings.length,
  });

  // Soft errors (bad filenames in an otherwise good upload) keep the job launchable
  // when at least one creative can be generated.
  const launchable = status !== 'INVALID';

  return {
    valid: launchable,
    status,
    totalCreatives: creatives.length,
    validCount,
    invalidCount: creatives.length - validCount,
    issues,
    warnings: uniqueWarnings,
    creatives,
    folderSummary: {
      square: folderImageCounts[CREATIVE_FOLDERS.SQUARE],
      vertical: folderImageCounts[CREATIVE_FOLDERS.STORY],
      horizontal: folderImageCounts[CREATIVE_FOLDERS.LANDSCAPE],
      creativesToGenerate: creatives.length,
    },
    placementMapping,
    recommendations,
  };
}

function dedupeWarnings(warnings: ValidationWarning[]): ValidationWarning[] {
  const seen = new Set<string>();
  const result: ValidationWarning[] = [];
  for (const w of warnings) {
    const key = `${w.code}|${w.creativeIndex ?? '*'}|${w.targetFolder ?? ''}|${w.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(w);
  }
  return result;
}

/** True when the report allows launch (VALID or VALID_WITH_WARNINGS). */
export function isValidationLaunchable(report: Pick<ValidationReport, 'valid' | 'status'>): boolean {
  return report.valid === true && report.status !== 'INVALID';
}

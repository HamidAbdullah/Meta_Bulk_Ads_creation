import { CREATIVE_FOLDERS, REQUIRED_FOLDERS } from './constants';
import type { CreativeFolderKey } from './types';

/** Human-readable placement names for UI. */
export const PLACEMENT_LABELS: Record<CreativeFolderKey, string> = {
  [CREATIVE_FOLDERS.SQUARE]: 'Square',
  [CREATIVE_FOLDERS.STORY]: 'Vertical',
  [CREATIVE_FOLDERS.LANDSCAPE]: 'Horizontal',
};

/**
 * Per-placement source priority when the preferred folder/asset is missing.
 * Square: S → V → H | Vertical: V → S → H | Horizontal: H → S → V
 */
export const PLACEMENT_FALLBACK_PRIORITY: Record<CreativeFolderKey, readonly CreativeFolderKey[]> = {
  [CREATIVE_FOLDERS.SQUARE]: [
    CREATIVE_FOLDERS.SQUARE,
    CREATIVE_FOLDERS.STORY,
    CREATIVE_FOLDERS.LANDSCAPE,
  ],
  [CREATIVE_FOLDERS.STORY]: [
    CREATIVE_FOLDERS.STORY,
    CREATIVE_FOLDERS.SQUARE,
    CREATIVE_FOLDERS.LANDSCAPE,
  ],
  [CREATIVE_FOLDERS.LANDSCAPE]: [
    CREATIVE_FOLDERS.LANDSCAPE,
    CREATIVE_FOLDERS.SQUARE,
    CREATIVE_FOLDERS.STORY,
  ],
};

export interface IndexAssetSource {
  folder: CreativeFolderKey;
  filename: string;
  path: string;
}

/** Sources available for a creative index, keyed by the folder the file lives in. */
export type IndexSourceMap = Partial<Record<CreativeFolderKey, IndexAssetSource>>;

export interface ResolvedPlacement {
  placement: CreativeFolderKey;
  source: IndexAssetSource;
  isFallback: boolean;
}

/**
 * Resolve which uploaded file should fill a Meta placement slot for one creative index.
 * Returns null only when this index has no readable image in any placement folder.
 */
export function resolvePlacementAsset(
  placement: CreativeFolderKey,
  sources: IndexSourceMap,
): ResolvedPlacement | null {
  const priority = PLACEMENT_FALLBACK_PRIORITY[placement];
  for (const folder of priority) {
    const source = sources[folder];
    if (source) {
      return {
        placement,
        source,
        isFallback: folder !== placement,
      };
    }
  }
  return null;
}

/**
 * Resolve Square / Vertical / Horizontal slots for one creative index.
 * When at least one source exists, all three placements are filled via fallbacks.
 */
export function resolveAllPlacements(
  sources: IndexSourceMap,
): Partial<Record<CreativeFolderKey, ResolvedPlacement>> {
  const resolved: Partial<Record<CreativeFolderKey, ResolvedPlacement>> = {};
  for (const placement of REQUIRED_FOLDERS) {
    const result = resolvePlacementAsset(placement, sources);
    if (result) resolved[placement] = result;
  }
  return resolved;
}

/**
 * Folder-level mapping for the upload summary (which folder feeds each placement).
 * Uses the richest available source folder according to each placement's priority.
 */
export function buildFolderLevelPlacementMapping(
  folderImageCounts: Record<CreativeFolderKey, number>,
): Array<{
  placement: CreativeFolderKey;
  label: string;
  sourceFolder: CreativeFolderKey | null;
  sourceLabel: string | null;
  isFallback: boolean;
  imageCount: number;
}> {
  return REQUIRED_FOLDERS.map((placement) => {
    const priority = PLACEMENT_FALLBACK_PRIORITY[placement];
    const sourceFolder =
      priority.find((folder) => (folderImageCounts[folder] ?? 0) > 0) ?? null;
    return {
      placement,
      label: PLACEMENT_LABELS[placement],
      sourceFolder,
      sourceLabel: sourceFolder ? PLACEMENT_LABELS[sourceFolder] : null,
      isFallback: sourceFolder !== null && sourceFolder !== placement,
      imageCount: sourceFolder ? folderImageCounts[sourceFolder] : 0,
    };
  });
}

export function recommendationForMissingFolders(
  missingFolders: CreativeFolderKey[],
  mapping: ReturnType<typeof buildFolderLevelPlacementMapping>,
  mediaNoun: 'image' | 'video' = 'image',
): string[] {
  const recommendations: string[] = [];
  const plural = `${mediaNoun}s`;

  if (missingFolders.length === 0) {
    recommendations.push('All three placement folders are present. Ads can optimize per placement.');
    return recommendations;
  }

  recommendations.push(
    'Recommended: upload dedicated Square, Vertical, and Horizontal assets for better Meta performance.',
  );

  for (const folder of missingFolders) {
    const entry = mapping.find((m) => m.placement === folder);
    const fallbackLabel = entry?.sourceLabel ?? 'available';
    recommendations.push(
      `${PLACEMENT_LABELS[folder]} placements will use ${fallbackLabel} ${plural} (fallback). Meta CTR and optimization may be lower.`,
    );
  }

  recommendations.push(`Ads will still run successfully with fallback ${plural}.`);
  return recommendations;
}

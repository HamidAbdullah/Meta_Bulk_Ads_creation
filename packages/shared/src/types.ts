import { CREATIVE_FOLDERS, ERROR_CATEGORIES, JOB_STATUS } from './constants';

export type CreativeFolderKey = (typeof CREATIVE_FOLDERS)[keyof typeof CREATIVE_FOLDERS];
export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];
export type ErrorCategory = (typeof ERROR_CATEGORIES)[keyof typeof ERROR_CATEGORIES];

/** Overall creative-folder validation outcome. */
export type ValidationStatus = 'VALID' | 'VALID_WITH_WARNINGS' | 'INVALID';

export interface CreativeAssetRef {
  folder: CreativeFolderKey;
  filename: string;
  path: string;
  /** Folder the bytes were loaded from (differs from `folder` when fallback is used). */
  sourceFolder?: CreativeFolderKey;
  isFallback?: boolean;
}

export interface CreativeGroupDefinition {
  index: string;
  assets: Partial<Record<CreativeFolderKey, CreativeAssetRef>>;
}

export interface UnreadableAssetRef {
  index: string;
  folder: CreativeFolderKey;
  filename: string;
}

export interface ValidationIssue {
  creativeIndex: string;
  code: string;
  message: string;
  missingFolders?: CreativeFolderKey[];
}

export interface ValidationWarning {
  code: string;
  message: string;
  creativeIndex?: string;
  missingFolders?: CreativeFolderKey[];
  targetFolder?: CreativeFolderKey;
  sourceFolder?: CreativeFolderKey;
}

export interface FolderImageSummary {
  square: number;
  vertical: number;
  horizontal: number;
  creativesToGenerate: number;
}

export interface PlacementMappingEntry {
  placement: CreativeFolderKey;
  label: string;
  sourceFolder: CreativeFolderKey | null;
  sourceLabel: string | null;
  isFallback: boolean;
  imageCount: number;
}

export interface ValidationReport {
  /** True when status is VALID or VALID_WITH_WARNINGS (launchable). */
  valid: boolean;
  status: ValidationStatus;
  totalCreatives: number;
  validCount: number;
  invalidCount: number;
  /** Hard errors (unreadable, unsupported format, no images, objective mismatch). */
  issues: ValidationIssue[];
  /** Soft issues (missing folders, fallbacks, duplicates). */
  warnings: ValidationWarning[];
  creatives: CreativeValidationItem[];
  folderSummary: FolderImageSummary;
  placementMapping: PlacementMappingEntry[];
  recommendations: string[];
  objectiveCompatible?: boolean;
  objectiveMessage?: string;
}

export interface CreativeValidationItem {
  index: string;
  valid: boolean;
  issues: string[];
  warnings: string[];
  assets: Partial<
    Record<
      CreativeFolderKey,
      {
        filename: string;
        sourceFolder: CreativeFolderKey;
        isFallback: boolean;
      }
    >
  >;
}

export interface AdContentInput {
  primaryText: string;
  headline: string;
  description: string;
  cta: string;
  destinationUrl: string;
}

/** High-level pipeline phase for job detail progress UI */
export type JobProgressPhase = 'UPLOADING_ASSETS' | 'CREATING_ADS' | 'DONE';

export interface JobProgressEvent {
  jobId: string;
  status: JobStatus;
  totalAds: number;
  createdAds: number;
  failedAds: number;
  remainingAds: number;
  uploadSpeed?: number;
  etaSeconds?: number;
  /** Overall 0–100 (assets + ads weighted when asset counts are present) */
  progressPercent: number;
  phase?: JobProgressPhase;
  totalAssets?: number;
  uploadedAssets?: number;
  failedAssets?: number;
  uploadingAssets?: number;
  pendingAssets?: number;
  /** Meta image/video file upload progress 0–100 */
  uploadProgressPercent?: number;
  /** Ad creation progress 0–100 */
  adProgressPercent?: number;
}

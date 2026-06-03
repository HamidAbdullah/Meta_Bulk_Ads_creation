import { CREATIVE_FOLDERS, ERROR_CATEGORIES, JOB_STATUS } from './constants';

export type CreativeFolderKey = (typeof CREATIVE_FOLDERS)[keyof typeof CREATIVE_FOLDERS];
export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];
export type ErrorCategory = (typeof ERROR_CATEGORIES)[keyof typeof ERROR_CATEGORIES];

export interface CreativeAssetRef {
  folder: CreativeFolderKey;
  filename: string;
  path: string;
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

export interface ValidationReport {
  valid: boolean;
  totalCreatives: number;
  validCount: number;
  invalidCount: number;
  issues: ValidationIssue[];
  creatives: CreativeValidationItem[];
  objectiveCompatible?: boolean;
  objectiveMessage?: string;
}

export interface CreativeValidationItem {
  index: string;
  valid: boolean;
  issues: string[];
  assets: Partial<Record<CreativeFolderKey, { filename: string }>>;
}

export interface AdContentInput {
  primaryText: string;
  headline: string;
  description: string;
  cta: string;
  destinationUrl: string;
}

export interface JobProgressEvent {
  jobId: string;
  status: JobStatus;
  totalAds: number;
  createdAds: number;
  failedAds: number;
  remainingAds: number;
  uploadSpeed?: number;
  etaSeconds?: number;
  progressPercent: number;
}

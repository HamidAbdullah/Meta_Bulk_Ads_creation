import type { MetaCreativePlacementMode } from '@bulk-ads/shared';

export type MetaLaunchAssetRef = {
  id: string;
  name: string;
  metaId?: string;
};

/** null = check skipped (not required for current placement mode) */
export type MetaLaunchAssetChecks = {
  adAccountCanAccessPage: boolean;
  adAccountCanAccessInstagram: boolean | null;
  pageLinkedToInstagram: boolean | null;
  sameBusinessManager: boolean | null;
};

export type MetaLaunchAssetValidationResult =
  | {
      valid: true;
      placementMode: MetaCreativePlacementMode;
      requiresInstagram: boolean;
      adAccount: MetaLaunchAssetRef;
      page: MetaLaunchAssetRef;
      instagram: MetaLaunchAssetRef | null;
      checks: MetaLaunchAssetChecks;
    }
  | {
      valid: false;
      placementMode: MetaCreativePlacementMode;
      requiresInstagram: boolean;
      code: string;
      message: string;
      fix: string;
      adAccount: MetaLaunchAssetRef | null;
      page: MetaLaunchAssetRef | null;
      instagram: MetaLaunchAssetRef | null;
      checks: MetaLaunchAssetChecks;
    };

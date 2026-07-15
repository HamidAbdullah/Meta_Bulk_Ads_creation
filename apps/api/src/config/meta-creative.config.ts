import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import {
  parseMetaCreativePlacementMode,
  requiresInstagramForPlacements,
  type MetaCreativePlacementMode,
} from '@bulk-ads/shared';

export function getMetaCreativePlacementMode(config: ConfigService): MetaCreativePlacementMode {
  return parseMetaCreativePlacementMode(config.get<string>('META_CREATIVE_PLACEMENT_MODE'));
}

/** Logs resolved placement mode once at API startup (env + parsed value). */
export function logMetaCreativeConfig(config: ConfigService, logger?: Logger): MetaCreativePlacementMode {
  const log = logger ?? new Logger('MetaCreativeConfig');
  const raw = config.get<string>('META_CREATIVE_PLACEMENT_MODE');
  const placementMode = getMetaCreativePlacementMode(config);
  const requiresInstagram = requiresInstagramForPlacements(placementMode);
  log.log(
    `[MetaCreativeConfig] placementMode=${placementMode} requiresInstagram=${requiresInstagram} env=${raw?.trim() || '(unset — default facebook_only)'} (Asset Feed Spec always includes Square+Vertical+Horizontal)`,
  );
  return placementMode;
}

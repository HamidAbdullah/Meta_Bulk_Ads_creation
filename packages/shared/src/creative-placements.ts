/** Controls which publisher platforms are included in bulk-upload creative payloads. */
export type MetaCreativePlacementMode = 'facebook_only' | 'facebook_and_instagram';

export function parseMetaCreativePlacementMode(
  value: string | undefined | null,
): MetaCreativePlacementMode {
  const raw = value?.trim().toLowerCase();
  if (!raw) return 'facebook_only';
  if (raw === 'facebook_only' || raw === 'facebook-only') return 'facebook_only';
  if (raw === 'facebook_and_instagram' || raw === 'facebook-and-instagram') {
    return 'facebook_and_instagram';
  }
  return 'facebook_only';
}

export function requiresInstagramForPlacements(mode: MetaCreativePlacementMode): boolean {
  return mode === 'facebook_and_instagram';
}

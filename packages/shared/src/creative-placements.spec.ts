import { parseMetaCreativePlacementMode, requiresInstagramForPlacements } from './creative-placements';

describe('parseMetaCreativePlacementMode', () => {
  it('defaults to facebook_only when unset', () => {
    expect(parseMetaCreativePlacementMode(undefined)).toBe('facebook_only');
    expect(parseMetaCreativePlacementMode(null)).toBe('facebook_only');
    expect(parseMetaCreativePlacementMode('')).toBe('facebook_only');
    expect(parseMetaCreativePlacementMode('   ')).toBe('facebook_only');
  });

  it('parses explicit modes', () => {
    expect(parseMetaCreativePlacementMode('facebook_only')).toBe('facebook_only');
    expect(parseMetaCreativePlacementMode('facebook-only')).toBe('facebook_only');
    expect(parseMetaCreativePlacementMode('facebook_and_instagram')).toBe('facebook_and_instagram');
    expect(parseMetaCreativePlacementMode('facebook-and-instagram')).toBe('facebook_and_instagram');
  });

  it('falls back to facebook_only for unknown values', () => {
    expect(parseMetaCreativePlacementMode('invalid')).toBe('facebook_only');
  });
});

describe('requiresInstagramForPlacements', () => {
  it('requires Instagram only for facebook_and_instagram', () => {
    expect(requiresInstagramForPlacements('facebook_only')).toBe(false);
    expect(requiresInstagramForPlacements('facebook_and_instagram')).toBe(true);
  });
});

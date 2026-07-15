import {
  buildPlacementCreativePayload,
  countCarouselArtifacts,
  PLACEMENT_IMAGE_LABELS,
  validatePlacementCreativePayload,
} from './meta-creative.builder';

const baseInput = {
  pageId: '123456',
  instagramUserId: '987654321',
  link: 'https://example.com',
  message: 'Primary text',
  headline: 'Headline',
  description: 'Description',
  callToAction: 'learn_more',
  imageHashes: { square: 'hash_sq', story: 'hash_st', landscape: 'hash_ls' },
};

describe('meta-creative.builder', () => {
  it('builds asset_feed_spec with placement rules, not child_attachments', () => {
    const payload = buildPlacementCreativePayload(baseInput);

    expect(payload.object_story_spec).toEqual({ page_id: '123456', instagram_user_id: '987654321' });
    expect(payload.object_story_spec).not.toHaveProperty('link_data');
    expect(payload.asset_feed_spec.ad_formats).toEqual(['SINGLE_IMAGE']);
    expect(payload.asset_feed_spec.optimization_type).toBe('PLACEMENT');
    expect(payload.asset_feed_spec.images).toHaveLength(3);
    expect(payload.asset_feed_spec.asset_customization_rules).toHaveLength(3);
    expect(payload.asset_feed_spec.images[0]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.FEED);
    expect(payload.asset_feed_spec.images[1]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.STORY);
    expect(payload.asset_feed_spec.images[2]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.LANDSCAPE);

    const feedRule = payload.asset_feed_spec.asset_customization_rules[0]?.customization_spec;
    expect(feedRule?.publisher_platforms).toContain('instagram');

    const counts = countCarouselArtifacts(payload);
    expect(counts.childAttachmentsCount).toBe(0);
    expect(counts.interactiveComponentsSpecCount).toBe(0);
  });

  it('builds facebook-only payload without instagram_user_id or instagram placements', () => {
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_only',
    });

    expect(payload.object_story_spec).toEqual({ page_id: '123456' });
    expect(payload.object_story_spec).not.toHaveProperty('instagram_user_id');

    for (const rule of payload.asset_feed_spec.asset_customization_rules) {
      expect(rule.customization_spec.publisher_platforms).toEqual(['facebook']);
      expect(rule.customization_spec).not.toHaveProperty('instagram_positions');
      expect(rule.customization_spec).not.toHaveProperty('messenger_positions');
    }
  });

  it('validates clean placement payload', () => {
    const payload = buildPlacementCreativePayload(baseInput);
    expect(() =>
      validatePlacementCreativePayload(payload.object_story_spec, payload.asset_feed_spec),
    ).not.toThrow();
  });

  it('rejects child_attachments carousel payloads', () => {
    const badSpec = {
      page_id: '123',
      link_data: {
        child_attachments: [{ image_hash: 'a' }, { image_hash: 'b' }],
      },
    };

    expect(() => validatePlacementCreativePayload(badSpec, {})).toThrow(
      /child_attachments count \(2\) != interactive_components_spec count \(0\)/,
    );
  });

  it('throws when child_attachments and interactive_components_spec counts differ', () => {
    const mismatched = {
      link_data: {
        child_attachments: [{ id: 1 }],
        interactive_components_spec: [{ id: 1 }, { id: 2 }],
      },
    };

    expect(() => validatePlacementCreativePayload(mismatched)).toThrow(
      /child_attachments count \(1\) != interactive_components_spec count \(2\)/,
    );
  });
});

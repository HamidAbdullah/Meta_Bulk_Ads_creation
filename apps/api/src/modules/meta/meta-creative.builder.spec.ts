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
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_and_instagram',
    });

    expect(payload.object_story_spec).toEqual({ page_id: '123456', instagram_user_id: '987654321' });
    expect(payload.object_story_spec).not.toHaveProperty('link_data');
    expect(payload.asset_feed_spec).toBeDefined();
    const feed = payload.asset_feed_spec!;
    expect(feed.ad_formats).toEqual(['SINGLE_IMAGE']);
    expect(feed.optimization_type).toBe('PLACEMENT');
    expect(feed.images).toHaveLength(3);
    expect(feed.asset_customization_rules).toHaveLength(3);
    expect(feed.images[0]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.FEED);
    expect(feed.images[1]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.STORY);
    expect(feed.images[2]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.LANDSCAPE);

    const feedRule = feed.asset_customization_rules[0]?.customization_spec;
    expect(feedRule?.publisher_platforms).toContain('instagram');

    const counts = countCarouselArtifacts(payload);
    expect(counts.childAttachmentsCount).toBe(0);
    expect(counts.interactiveComponentsSpecCount).toBe(0);
  });

  it('builds facebook-only payload as link_data without instagram or placement DCO', () => {
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_only',
    });

    expect(payload.object_story_spec).toMatchObject({
      page_id: '123456',
      link_data: expect.objectContaining({
        image_hash: 'hash_sq',
        link: 'https://example.com',
      }),
    });
    expect(payload.object_story_spec).not.toHaveProperty('instagram_user_id');
    expect(payload.asset_feed_spec).toBeUndefined();

    expect(() =>
      validatePlacementCreativePayload(payload.object_story_spec, payload.asset_feed_spec),
    ).not.toThrow();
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

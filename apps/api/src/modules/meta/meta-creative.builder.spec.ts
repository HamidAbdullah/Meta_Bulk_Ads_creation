import {
  assertFacebookOnlyHasNoInstagramPublishers,
  buildFacebookOnlyLinkCreative,
  buildPlacementCreativePayload,
  buildPlacementVideoCreativePayload,
  countCarouselArtifacts,
  PLACEMENT_IMAGE_LABELS,
  summarizePlacementPayload,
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
  it('builds asset_feed_spec with all three placement hashes for facebook_and_instagram', () => {
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_and_instagram',
    });

    expect(payload.object_story_spec).toEqual({ page_id: '123456', instagram_user_id: '987654321' });
    expect(payload.object_story_spec).not.toHaveProperty('link_data');
    expect(payload.use_page_actor_override).toBeUndefined();
    expect(payload.asset_feed_spec).toBeDefined();
    const feed = payload.asset_feed_spec!;
    expect(feed.ad_formats).toEqual(['SINGLE_IMAGE']);
    expect(feed.optimization_type).toBe('PLACEMENT');
    expect(feed.images).toHaveLength(3);
    expect(feed.images!.map((i) => i.hash)).toEqual(['hash_sq', 'hash_st', 'hash_ls']);
    expect(feed.asset_customization_rules).toHaveLength(3);
    expect(feed.images![0]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.FEED);
    expect(feed.images![1]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.STORY);
    expect(feed.images![2]?.adlabels[0]?.name).toBe(PLACEMENT_IMAGE_LABELS.LANDSCAPE);

    const feedRule = feed.asset_customization_rules[0]?.customization_spec;
    expect(feedRule?.publisher_platforms).toContain('instagram');

    const storyRule = feed.asset_customization_rules[1]?.customization_spec;
    expect(storyRule?.facebook_positions).toEqual(expect.arrayContaining(['story', 'facebook_reels']));
    expect(storyRule?.instagram_positions).toEqual(
      expect.arrayContaining(['story', 'reels', 'profile_reels']),
    );

    const landscapeRule = feed.asset_customization_rules[2]?.customization_spec;
    expect(landscapeRule?.facebook_positions).toEqual(
      expect.arrayContaining(['right_hand_column', 'search']),
    );

    const counts = countCarouselArtifacts(payload);
    expect(counts.childAttachmentsCount).toBe(0);
    expect(counts.interactiveComponentsSpecCount).toBe(0);
  });

  it('builds facebook_only with Asset Feed Spec, Facebook-only publishers, and page actor override', () => {
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_only',
    });

    expect(payload.object_story_spec).toEqual({ page_id: '123456' });
    expect(payload.object_story_spec).not.toHaveProperty('link_data');
    expect(payload.object_story_spec).not.toHaveProperty('instagram_user_id');
    expect(payload.use_page_actor_override).toBe(true);
    expect(payload.asset_feed_spec).toBeDefined();

    const feed = payload.asset_feed_spec!;
    expect(feed.images).toHaveLength(3);
    expect(feed.images!.map((i) => i.hash)).toEqual(['hash_sq', 'hash_st', 'hash_ls']);
    expect(feed.asset_customization_rules).toHaveLength(3);

    const summary = summarizePlacementPayload(payload);
    expect(summary.publisher_platforms).toEqual(['facebook']);
    expect(summary.instagram_positions).toEqual([]);
    expect(summary.messenger_positions).toEqual([]);
    expect(summary.hasInstagramInPublishers).toBe(false);
    expect(summary.hasMessengerInPublishers).toBe(false);
    expect(summary.squareHash).toBe('hash_sq');
    expect(summary.verticalHash).toBe('hash_st');
    expect(summary.horizontalHash).toBe('hash_ls');

    expect(() => assertFacebookOnlyHasNoInstagramPublishers(payload)).not.toThrow();
    expect(() =>
      validatePlacementCreativePayload(payload.object_story_spec, payload.asset_feed_spec),
    ).not.toThrow();
  });

  it('legacy buildFacebookOnlyLinkCreative still produces Square-only link_data', () => {
    const payload = buildFacebookOnlyLinkCreative(baseInput);
    expect(payload.asset_feed_spec).toBeUndefined();
    expect(payload.object_story_spec).toMatchObject({
      link_data: expect.objectContaining({ image_hash: 'hash_sq' }),
    });
  });

  it('validates clean placement payload', () => {
    const payload = buildPlacementCreativePayload(baseInput);
    expect(() =>
      validatePlacementCreativePayload(payload.object_story_spec, payload.asset_feed_spec),
    ).not.toThrow();
  });

  it('rejects payloads with fewer than 3 placement images', () => {
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_only',
    });
    const broken = {
      ...payload.asset_feed_spec!,
      images: payload.asset_feed_spec!.images!.slice(0, 1),
    };
    expect(() => validatePlacementCreativePayload(payload.object_story_spec, broken)).toThrow(
      /requires 3 placement images/,
    );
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

  it('builds SINGLE_VIDEO placement asset feed with video_label rules', () => {
    const payload = buildPlacementVideoCreativePayload({
      ...baseInput,
      placementMode: 'facebook_and_instagram',
      videoIds: { square: 'vid_sq', story: 'vid_st', landscape: 'vid_ls' },
      thumbnailHashes: { square: 'th_sq', story: 'th_st', landscape: 'th_ls' },
    });

    expect(payload.asset_feed_spec?.ad_formats).toEqual(['SINGLE_VIDEO']);
    expect(payload.asset_feed_spec?.videos).toHaveLength(3);
    expect(payload.asset_feed_spec?.videos?.map((v) => v.video_id)).toEqual([
      'vid_sq',
      'vid_st',
      'vid_ls',
    ]);
    expect(payload.asset_feed_spec?.asset_customization_rules[0]?.video_label?.name).toBe(
      PLACEMENT_IMAGE_LABELS.FEED,
    );
    expect(payload.asset_feed_spec?.asset_customization_rules[0]?.image_label).toBeUndefined();

    expect(() =>
      validatePlacementCreativePayload(payload.object_story_spec, payload.asset_feed_spec),
    ).not.toThrow();

    const summary = summarizePlacementPayload(payload);
    expect(summary.squareVideoId).toBe('vid_sq');
    expect(summary.verticalVideoId).toBe('vid_st');
    expect(summary.horizontalVideoId).toBe('vid_ls');
  });

  it('routes buildPlacementCreativePayload to video builder when videoIds present', () => {
    const payload = buildPlacementCreativePayload({
      ...baseInput,
      placementMode: 'facebook_only',
      videoIds: { square: 'v1', story: 'v2', landscape: 'v3' },
      thumbnailHashes: baseInput.imageHashes,
    });
    expect(payload.asset_feed_spec?.ad_formats).toEqual(['SINGLE_VIDEO']);
    expect(payload.use_page_actor_override).toBe(true);
    assertFacebookOnlyHasNoInstagramPublishers(payload);
  });
});

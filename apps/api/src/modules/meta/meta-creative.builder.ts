import {
  requiresInstagramForPlacements,
  type MetaCreativePlacementMode,
} from '@bulk-ads/shared';

/** Placement image labels — map folder assets to Meta placement rules (not carousel cards). */
export const PLACEMENT_IMAGE_LABELS = {
  FEED: 'placement_feed',
  STORY: 'placement_story',
  LANDSCAPE: 'placement_landscape',
} as const;

export interface PlacementCreativeInput {
  pageId: string;
  /** Required when placementMode is facebook_and_instagram */
  instagramUserId?: string;
  placementMode?: MetaCreativePlacementMode;
  link: string;
  message: string;
  headline: string;
  description: string;
  callToAction: string;
  imageHashes: { square: string; story: string; landscape: string };
  /** When set, builds a SINGLE_VIDEO placement creative instead of SINGLE_IMAGE. */
  videoIds?: { square: string; story: string; landscape: string };
  /** Thumbnail image hashes paired with each placement video (Meta preview + delivery). */
  thumbnailHashes?: { square: string; story: string; landscape: string };
}

export type MetaObjectStorySpec =
  | { page_id: string }
  | { page_id: string; instagram_user_id: string }
  | {
      page_id: string;
      link_data: {
        link: string;
        message: string;
        name: string;
        description: string;
        call_to_action: { type: string; value: { link: string } };
        image_hash: string;
      };
    };

export interface MetaCreativePayload {
  object_story_spec: MetaObjectStorySpec;
  asset_feed_spec?: {
    ad_formats: ['SINGLE_IMAGE'] | ['SINGLE_VIDEO'];
    optimization_type: 'PLACEMENT';
    images?: Array<{ hash: string; adlabels: Array<{ name: string }> }>;
    videos?: Array<{
      video_id: string;
      thumbnail_hash?: string;
      adlabels: Array<{ name: string }>;
    }>;
    bodies: Array<{ text: string }>;
    titles: Array<{ text: string }>;
    descriptions: Array<{ text: string }>;
    call_to_action_types: string[];
    link_urls: Array<{ website_url: string }>;
    asset_customization_rules: AssetCustomizationRule[];
  };
  /**
   * When true, Meta uses the Facebook Page as the actor for any Instagram-facing
   * delivery (Advantage+ ad sets, Story/Reels identity). Used for facebook_only
   * when no Instagram business account is linked.
   */
  use_page_actor_override?: boolean;
}

type AssetCustomizationRule = {
  customization_spec: Record<string, string | string[]>;
  image_label?: { name: string };
  video_label?: { name: string };
};

export function resolveCreativePlacementMode(input: PlacementCreativeInput): MetaCreativePlacementMode {
  if (input.placementMode) return input.placementMode;
  return input.instagramUserId ? 'facebook_and_instagram' : 'facebook_only';
}

/**
 * Classic single-image link ad — Square only. Kept for explicit opt-in / legacy tests.
 * Bulk upload must NOT use this when Vertical/Horizontal hashes are available.
 */
export function buildFacebookOnlyLinkCreative(input: PlacementCreativeInput): MetaCreativePayload {
  const cta = input.callToAction.trim().toUpperCase();
  const link = input.link.trim();

  return {
    object_story_spec: {
      page_id: input.pageId,
      link_data: {
        link,
        message: input.message,
        name: input.headline,
        description: input.description,
        call_to_action: { type: cta, value: { link } },
        image_hash: input.imageHashes.square,
      },
    },
  };
}

function buildFeedRule(includeInstagram: boolean): AssetCustomizationRule {
  if (includeInstagram) {
    return {
      customization_spec: {
        publisher_platforms: ['facebook', 'instagram'],
        facebook_positions: ['feed', 'marketplace', 'video_feeds', 'profile_feed', 'biz_disco_feed'],
        instagram_positions: ['stream', 'explore', 'profile_feed'],
      },
      image_label: { name: PLACEMENT_IMAGE_LABELS.FEED },
    };
  }

  return {
    customization_spec: {
      publisher_platforms: ['facebook'],
      facebook_positions: ['feed', 'marketplace', 'video_feeds', 'profile_feed', 'biz_disco_feed'],
    },
    image_label: { name: PLACEMENT_IMAGE_LABELS.FEED },
  };
}

/**
 * Vertical placements.
 * facebook_only: publishers MUST be only ["facebook"] — no messenger, no instagram_positions.
 * (messenger + reels previously caused Meta to demand an Instagram identity.)
 */
function buildStoryRule(includeInstagram: boolean): AssetCustomizationRule {
  if (includeInstagram) {
    return {
      customization_spec: {
        publisher_platforms: ['facebook', 'instagram', 'messenger'],
        facebook_positions: ['story', 'facebook_reels'],
        instagram_positions: ['story', 'reels', 'profile_reels'],
        messenger_positions: ['story'],
      },
      image_label: { name: PLACEMENT_IMAGE_LABELS.STORY },
    };
  }

  return {
    customization_spec: {
      publisher_platforms: ['facebook'],
      facebook_positions: ['story', 'facebook_reels'],
    },
    image_label: { name: PLACEMENT_IMAGE_LABELS.STORY },
  };
}

function buildLandscapeRule(includeInstagram: boolean): AssetCustomizationRule {
  if (includeInstagram) {
    return {
      customization_spec: {
        publisher_platforms: ['facebook', 'instagram'],
        facebook_positions: ['right_hand_column', 'search'],
        instagram_positions: ['explore', 'ig_search'],
      },
      image_label: { name: PLACEMENT_IMAGE_LABELS.LANDSCAPE },
    };
  }

  return {
    customization_spec: {
      publisher_platforms: ['facebook'],
      facebook_positions: ['right_hand_column', 'search'],
    },
    image_label: { name: PLACEMENT_IMAGE_LABELS.LANDSCAPE },
  };
}

function buildSharedCreativeShell(input: PlacementCreativeInput): {
  includeInstagram: boolean;
  object_story_spec: MetaObjectStorySpec;
  cta: string;
  use_page_actor_override?: boolean;
} {
  const placementMode = resolveCreativePlacementMode(input);
  const includeInstagram = requiresInstagramForPlacements(placementMode);

  if (includeInstagram && !input.instagramUserId?.trim()) {
    throw new Error(
      'instagramUserId is required when META_CREATIVE_PLACEMENT_MODE=facebook_and_instagram',
    );
  }

  const cta = input.callToAction.trim().toUpperCase();
  const object_story_spec: MetaObjectStorySpec = includeInstagram
    ? { page_id: input.pageId, instagram_user_id: input.instagramUserId!.trim() }
    : { page_id: input.pageId };

  return {
    includeInstagram,
    object_story_spec,
    cta,
    ...(includeInstagram ? {} : { use_page_actor_override: true as const }),
  };
}

function toVideoRules(includeInstagram: boolean): AssetCustomizationRule[] {
  return [
    buildFeedRule(includeInstagram),
    buildStoryRule(includeInstagram),
    buildLandscapeRule(includeInstagram),
  ].map((rule) => ({
    customization_spec: rule.customization_spec,
    video_label: rule.image_label,
  }));
}

/**
 * Build a Placement Asset Feed Spec using Square / Vertical / Horizontal hashes.
 *
 * Mapping:
 * - Feed → Square
 * - Stories / Reels → Vertical
 * - Right column / search → Horizontal
 *
 * facebook_only: publishers are only ["facebook"]; never sets instagram_user_id /
 * instagram_positions. Uses use_page_actor_override so Meta can still satisfy
 * Instagram identity checks from Advantage+ ad sets using the Page.
 *
 * When `videoIds` are present, builds SINGLE_VIDEO with placement video_label rules.
 */
export function buildPlacementCreativePayload(input: PlacementCreativeInput): MetaCreativePayload {
  if (input.videoIds) {
    return buildPlacementVideoCreativePayload(input);
  }

  const shell = buildSharedCreativeShell(input);
  const square = input.imageHashes.square?.trim();
  const story = input.imageHashes.story?.trim();
  const landscape = input.imageHashes.landscape?.trim();

  if (!square || !story || !landscape) {
    throw new Error(
      `Placement creative requires square, story, and landscape image hashes (got square=${!!square} story=${!!story} landscape=${!!landscape})`,
    );
  }

  return {
    object_story_spec: shell.object_story_spec,
    ...(shell.use_page_actor_override ? { use_page_actor_override: true } : {}),
    asset_feed_spec: {
      ad_formats: ['SINGLE_IMAGE'],
      optimization_type: 'PLACEMENT',
      images: [
        { hash: square, adlabels: [{ name: PLACEMENT_IMAGE_LABELS.FEED }] },
        { hash: story, adlabels: [{ name: PLACEMENT_IMAGE_LABELS.STORY }] },
        { hash: landscape, adlabels: [{ name: PLACEMENT_IMAGE_LABELS.LANDSCAPE }] },
      ],
      bodies: [{ text: input.message }],
      titles: [{ text: input.headline }],
      descriptions: [{ text: input.description }],
      call_to_action_types: [shell.cta],
      link_urls: [{ website_url: input.link }],
      asset_customization_rules: [
        buildFeedRule(shell.includeInstagram),
        buildStoryRule(shell.includeInstagram),
        buildLandscapeRule(shell.includeInstagram),
      ],
    },
  };
}

/** Placement Asset Feed Spec for video creatives (Square / Vertical / Horizontal). */
export function buildPlacementVideoCreativePayload(input: PlacementCreativeInput): MetaCreativePayload {
  const shell = buildSharedCreativeShell(input);
  const videos = input.videoIds;
  const thumbs = input.thumbnailHashes ?? input.imageHashes;

  const square = videos?.square?.trim();
  const story = videos?.story?.trim();
  const landscape = videos?.landscape?.trim();
  const thumbSq = thumbs.square?.trim();
  const thumbSt = thumbs.story?.trim();
  const thumbLs = thumbs.landscape?.trim();

  if (!square || !story || !landscape) {
    throw new Error(
      `Placement video creative requires square, story, and landscape video ids (got square=${!!square} story=${!!story} landscape=${!!landscape})`,
    );
  }
  if (!thumbSq || !thumbSt || !thumbLs) {
    throw new Error(
      `Placement video creative requires thumbnail image hashes for all three placements`,
    );
  }

  return {
    object_story_spec: shell.object_story_spec,
    ...(shell.use_page_actor_override ? { use_page_actor_override: true } : {}),
    asset_feed_spec: {
      ad_formats: ['SINGLE_VIDEO'],
      optimization_type: 'PLACEMENT',
      videos: [
        {
          video_id: square,
          thumbnail_hash: thumbSq,
          adlabels: [{ name: PLACEMENT_IMAGE_LABELS.FEED }],
        },
        {
          video_id: story,
          thumbnail_hash: thumbSt,
          adlabels: [{ name: PLACEMENT_IMAGE_LABELS.STORY }],
        },
        {
          video_id: landscape,
          thumbnail_hash: thumbLs,
          adlabels: [{ name: PLACEMENT_IMAGE_LABELS.LANDSCAPE }],
        },
      ],
      bodies: [{ text: input.message }],
      titles: [{ text: input.headline }],
      descriptions: [{ text: input.description }],
      call_to_action_types: [shell.cta],
      link_urls: [{ website_url: input.link }],
      asset_customization_rules: toVideoRules(shell.includeInstagram),
    },
  };
}

/** Flatten publisher / position fields from asset_feed_spec for debug logs. */
export function summarizePlacementPayload(payload: MetaCreativePayload): Record<string, unknown> {
  const storySpec = payload.object_story_spec as Record<string, unknown>;
  const rules = payload.asset_feed_spec?.asset_customization_rules ?? [];
  const publisherPlatforms = new Set<string>();
  const facebookPositions = new Set<string>();
  const instagramPositions = new Set<string>();
  const devicePlatforms = new Set<string>();
  const messengerPositions = new Set<string>();

  for (const rule of rules) {
    const spec = rule.customization_spec;
    for (const p of (spec.publisher_platforms as string[] | undefined) ?? []) publisherPlatforms.add(p);
    for (const p of (spec.facebook_positions as string[] | undefined) ?? []) facebookPositions.add(p);
    for (const p of (spec.instagram_positions as string[] | undefined) ?? []) instagramPositions.add(p);
    for (const p of (spec.device_platforms as string[] | undefined) ?? []) devicePlatforms.add(p);
    for (const p of (spec.messenger_positions as string[] | undefined) ?? []) messengerPositions.add(p);
  }

  const images = payload.asset_feed_spec?.images ?? [];
  const videos = payload.asset_feed_spec?.videos ?? [];
  const squareHash = images.find((i) => i.adlabels.some((l) => l.name === PLACEMENT_IMAGE_LABELS.FEED))?.hash;
  const verticalHash = images.find((i) =>
    i.adlabels.some((l) => l.name === PLACEMENT_IMAGE_LABELS.STORY),
  )?.hash;
  const horizontalHash = images.find((i) =>
    i.adlabels.some((l) => l.name === PLACEMENT_IMAGE_LABELS.LANDSCAPE),
  )?.hash;
  const squareVideoId = videos.find((v) =>
    v.adlabels.some((l) => l.name === PLACEMENT_IMAGE_LABELS.FEED),
  )?.video_id;
  const verticalVideoId = videos.find((v) =>
    v.adlabels.some((l) => l.name === PLACEMENT_IMAGE_LABELS.STORY),
  )?.video_id;
  const horizontalVideoId = videos.find((v) =>
    v.adlabels.some((l) => l.name === PLACEMENT_IMAGE_LABELS.LANDSCAPE),
  )?.video_id;

  return {
    page_id: storySpec.page_id ?? null,
    instagram_user_id: storySpec.instagram_user_id ?? null,
    instagram_actor_id: null,
    use_page_actor_override: payload.use_page_actor_override ?? false,
    publisher_platforms: [...publisherPlatforms].sort(),
    facebook_positions: [...facebookPositions].sort(),
    instagram_positions: [...instagramPositions].sort(),
    messenger_positions: [...messengerPositions].sort(),
    device_platforms: [...devicePlatforms].sort(),
    ad_formats: payload.asset_feed_spec?.ad_formats ?? [],
    squareHash: squareHash ?? null,
    verticalHash: verticalHash ?? null,
    horizontalHash: horizontalHash ?? null,
    squareVideoId: squareVideoId ?? null,
    verticalVideoId: verticalVideoId ?? null,
    horizontalVideoId: horizontalVideoId ?? null,
    object_story_spec: payload.object_story_spec,
    asset_feed_spec: payload.asset_feed_spec,
    hasInstagramInPublishers: publisherPlatforms.has('instagram'),
    hasMessengerInPublishers: publisherPlatforms.has('messenger'),
  };
}

/** Structured debug snapshot for creative pipeline logs. */
export function describePlacementCreativeAssets(input: {
  index?: string;
  assets?: Array<{ type: string; filename: string; localPath?: string | null; metaImageHash?: string | null }>;
  imageHashes: { square: string; story: string; landscape: string };
}): Record<string, unknown> {
  const byType = Object.fromEntries((input.assets ?? []).map((a) => [a.type, a]));
  return {
    creativeIndex: input.index,
    square: {
      filename: byType.SQUARE?.filename,
      path: byType.SQUARE?.localPath,
      hash: input.imageHashes.square,
    },
    vertical: {
      filename: byType.STORY?.filename,
      path: byType.STORY?.localPath,
      hash: input.imageHashes.story,
    },
    horizontal: {
      filename: byType.LANDSCAPE?.filename,
      path: byType.LANDSCAPE?.localPath,
      hash: input.imageHashes.landscape,
    },
    distinctHashes: new Set([
      input.imageHashes.square,
      input.imageHashes.story,
      input.imageHashes.landscape,
    ]).size,
  };
}

export function countCarouselArtifacts(spec: unknown): {
  childAttachmentsCount: number;
  interactiveComponentsSpecCount: number;
} {
  let childAttachmentsCount = 0;
  let interactiveComponentsSpecCount = 0;

  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;

    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }

    const obj = node as Record<string, unknown>;

    if (Array.isArray(obj.child_attachments)) {
      childAttachmentsCount += obj.child_attachments.length;
    }

    if (obj.interactive_components_spec !== undefined && obj.interactive_components_spec !== null) {
      if (Array.isArray(obj.interactive_components_spec)) {
        interactiveComponentsSpecCount += obj.interactive_components_spec.length;
      } else {
        interactiveComponentsSpecCount += 1;
      }
    }

    Object.values(obj).forEach(walk);
  };

  walk(spec);
  return { childAttachmentsCount, interactiveComponentsSpecCount };
}

/** Reject carousel / child attachment creatives before calling Meta. */
export function validatePlacementCreativePayload(
  objectStorySpec: unknown,
  assetFeedSpec?: unknown,
): { childAttachmentsCount: number; interactiveComponentsSpecCount: number } {
  const oss = countCarouselArtifacts(objectStorySpec);
  const afs = countCarouselArtifacts(assetFeedSpec);
  const childAttachmentsCount = oss.childAttachmentsCount + afs.childAttachmentsCount;
  const interactiveComponentsSpecCount =
    oss.interactiveComponentsSpecCount + afs.interactiveComponentsSpecCount;

  if (childAttachmentsCount !== interactiveComponentsSpecCount) {
    throw new Error(
      `Creative validation error: child_attachments count (${childAttachmentsCount}) != interactive_components_spec count (${interactiveComponentsSpecCount})`,
    );
  }

  if (childAttachmentsCount > 0) {
    throw new Error(
      `Invalid creative payload: child_attachments not allowed (found ${childAttachmentsCount})`,
    );
  }

  if (interactiveComponentsSpecCount > 0) {
    throw new Error(
      `Invalid creative payload: interactive_components_spec not allowed (found ${interactiveComponentsSpecCount})`,
    );
  }

  const storySpec = objectStorySpec as { link_data?: { image_hash?: string } };
  if (storySpec?.link_data) {
    return { childAttachmentsCount, interactiveComponentsSpecCount };
  }

  if (!assetFeedSpec || typeof assetFeedSpec !== 'object') {
    throw new Error('asset_feed_spec is required for placement creatives');
  }

  const feed = assetFeedSpec as {
    ad_formats?: string[];
    asset_customization_rules?: Array<{
      customization_spec?: Record<string, unknown>;
      image_label?: { name?: string };
      video_label?: { name?: string };
    }>;
    images?: Array<{ hash?: string; adlabels?: Array<{ name?: string }> }>;
    videos?: Array<{
      video_id?: string;
      thumbnail_hash?: string;
      adlabels?: Array<{ name?: string }>;
    }>;
  };

  const isVideo = feed.ad_formats?.includes('SINGLE_VIDEO');
  const isImage = feed.ad_formats?.includes('SINGLE_IMAGE');
  if (!isVideo && !isImage) {
    throw new Error('asset_feed_spec.ad_formats must be SINGLE_IMAGE or SINGLE_VIDEO');
  }
  if (!feed.asset_customization_rules || feed.asset_customization_rules.length < 2) {
    throw new Error('asset_feed_spec requires at least 2 asset_customization_rules');
  }

  if (isVideo) {
    if (!feed.videos || feed.videos.length < 3) {
      throw new Error('asset_feed_spec requires 3 placement videos (square, vertical, horizontal)');
    }
    const videoIds = feed.videos.map((v) => v.video_id).filter(Boolean);
    if (videoIds.length < 3) {
      throw new Error('asset_feed_spec videos are missing video_id values');
    }
    const labels = feed.videos.flatMap((v) => v.adlabels?.map((l) => l.name) ?? []);
    for (const required of Object.values(PLACEMENT_IMAGE_LABELS)) {
      if (!labels.includes(required)) {
        throw new Error(`asset_feed_spec missing video label ${required}`);
      }
    }
    for (const rule of feed.asset_customization_rules) {
      if (!rule.video_label?.name) {
        throw new Error('asset_feed_spec video rules require video_label');
      }
    }
  } else {
    if (!feed.images || feed.images.length < 3) {
      throw new Error('asset_feed_spec requires 3 placement images (square, vertical, horizontal)');
    }
    const hashes = feed.images.map((img) => img.hash).filter(Boolean);
    if (hashes.length < 3) {
      throw new Error('asset_feed_spec images are missing hash values');
    }
    const labels = feed.images.flatMap((img) => img.adlabels?.map((l) => l.name) ?? []);
    for (const required of Object.values(PLACEMENT_IMAGE_LABELS)) {
      if (!labels.includes(required)) {
        throw new Error(`asset_feed_spec missing image label ${required}`);
      }
    }
  }

  return { childAttachmentsCount, interactiveComponentsSpecCount };
}

/** Assert facebook_only payloads never enable Instagram delivery platforms. */
export function assertFacebookOnlyHasNoInstagramPublishers(payload: MetaCreativePayload): void {
  const summary = summarizePlacementPayload(payload);
  if (summary.hasInstagramInPublishers) {
    throw new Error('facebook_only payload must not include instagram in publisher_platforms');
  }
  if ((summary.instagram_positions as string[]).length > 0) {
    throw new Error('facebook_only payload must not include instagram_positions');
  }
  if ((payload.object_story_spec as { instagram_user_id?: string }).instagram_user_id) {
    throw new Error('facebook_only payload must not include instagram_user_id');
  }
}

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
    ad_formats: ['SINGLE_IMAGE'];
    optimization_type: 'PLACEMENT';
    images: Array<{ hash: string; adlabels: Array<{ name: string }> }>;
    bodies: Array<{ text: string }>;
    titles: Array<{ text: string }>;
    descriptions: Array<{ text: string }>;
    call_to_action_types: string[];
    link_urls: Array<{ website_url: string }>;
    asset_customization_rules: AssetCustomizationRule[];
  };
}

type AssetCustomizationRule = {
  customization_spec: Record<string, string | string[]>;
  image_label: { name: string };
};

export function resolveCreativePlacementMode(input: PlacementCreativeInput): MetaCreativePlacementMode {
  if (input.placementMode) return input.placementMode;
  return input.instagramUserId ? 'facebook_and_instagram' : 'facebook_only';
}

/** Classic single-image link ad — no Story/Reels placements, no Instagram required. */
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

export function buildPlacementCreativePayload(input: PlacementCreativeInput): MetaCreativePayload {
  const placementMode = resolveCreativePlacementMode(input);
  if (placementMode === 'facebook_only') {
    return buildFacebookOnlyLinkCreative(input);
  }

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

  const feedRule: AssetCustomizationRule = {
    customization_spec: {
      publisher_platforms: ['facebook', 'instagram'],
      facebook_positions: ['feed', 'marketplace', 'video_feeds', 'profile_feed', 'biz_disco_feed'],
      instagram_positions: ['stream', 'explore', 'profile_feed'],
    },
    image_label: { name: PLACEMENT_IMAGE_LABELS.FEED },
  };

  const storyRule: AssetCustomizationRule = {
    customization_spec: {
      publisher_platforms: ['facebook', 'instagram', 'messenger'],
      facebook_positions: ['story', 'facebook_reels'],
      instagram_positions: ['story', 'reels', 'profile_reels'],
      messenger_positions: ['story'],
    },
    image_label: { name: PLACEMENT_IMAGE_LABELS.STORY },
  };

  return {
    object_story_spec,
    asset_feed_spec: {
      ad_formats: ['SINGLE_IMAGE'],
      optimization_type: 'PLACEMENT',
      images: [
        {
          hash: input.imageHashes.square,
          adlabels: [{ name: PLACEMENT_IMAGE_LABELS.FEED }],
        },
        {
          hash: input.imageHashes.story,
          adlabels: [{ name: PLACEMENT_IMAGE_LABELS.STORY }],
        },
        {
          hash: input.imageHashes.landscape,
          adlabels: [{ name: PLACEMENT_IMAGE_LABELS.LANDSCAPE }],
        },
      ],
      bodies: [{ text: input.message }],
      titles: [{ text: input.headline }],
      descriptions: [{ text: input.description }],
      call_to_action_types: [cta],
      link_urls: [{ website_url: input.link }],
      asset_customization_rules: [
        feedRule,
        storyRule,
        {
          customization_spec: {
            publisher_platforms: ['facebook', 'instagram'],
            facebook_positions: ['right_hand_column', 'search'],
            instagram_positions: ['explore', 'ig_search'],
          },
          image_label: { name: PLACEMENT_IMAGE_LABELS.LANDSCAPE },
        },
      ],
    },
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

  const storySpec = objectStorySpec as { link_data?: unknown };
  if (storySpec?.link_data) {
    return { childAttachmentsCount, interactiveComponentsSpecCount };
  }

  if (!assetFeedSpec || typeof assetFeedSpec !== 'object') {
    throw new Error('asset_feed_spec is required for placement creatives');
  }

  const feed = assetFeedSpec as { ad_formats?: string[]; asset_customization_rules?: unknown[] };
  if (!feed.ad_formats?.includes('SINGLE_IMAGE')) {
    throw new Error('asset_feed_spec.ad_formats must be SINGLE_IMAGE');
  }
  if (!feed.asset_customization_rules || feed.asset_customization_rules.length < 2) {
    throw new Error('asset_feed_spec requires at least 2 asset_customization_rules');
  }

  return { childAttachmentsCount, interactiveComponentsSpecCount };
}

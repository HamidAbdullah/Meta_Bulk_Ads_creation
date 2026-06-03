import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { withExponentialRetry, isRateLimitError, isNetworkError } from '../../common/utils/retry.util';
import { isMockMeta } from '../../config/local.config';
import { CTA_OPTIONS, formatCtaLabel } from '@bulk-ads/shared';
import {
  buildPlacementCreativePayload,
  validatePlacementCreativePayload,
  type PlacementCreativeInput,
} from './meta-creative.builder';

export interface MetaAdAccount {
  id: string;
  name: string;
  account_status?: number;
}

export interface MetaCampaign {
  id: string;
  name: string;
  status: string;
  objective?: string;
}

export interface MetaAdSet {
  id: string;
  name: string;
  status: string;
  optimization_goal?: string;
  destination_type?: string;
}

export interface MetaImageUploadResult {
  hash: string;
}

export interface MetaCreativeResult {
  id: string;
}

export interface MetaAdResult {
  id: string;
}

@Injectable()
export class MetaApiService {
  private readonly logger = new Logger(MetaApiService.name);
  private readonly apiVersion: string;
  private readonly baseUrl: string;
  private lastRequestAt = 0;
  private readonly minRequestIntervalMs: number;

  constructor(private config: ConfigService) {
    this.apiVersion = config.get('META_API_VERSION', 'v21.0');
    this.baseUrl = `https://graph.facebook.com/${this.apiVersion}`;
    this.minRequestIntervalMs = parseInt(config.get('META_RATE_LIMIT_MS', '100'), 10);
  }

  async validateAccessToken(accessToken: string): Promise<{ id: string; name?: string }> {
    if (isMockMeta()) {
      return { id: 'mock-user', name: 'Mock User' };
    }
    const data = await this.graphGet<{ id: string; name?: string }>(accessToken, 'me', {
      fields: 'id,name',
    });
    return data;
  }

  getOAuthUrl(state: string): string {
    const appId = this.config.getOrThrow('META_APP_ID');
    const redirectUri = encodeURIComponent(this.config.getOrThrow('META_REDIRECT_URI'));
    const scopes = encodeURIComponent('ads_management,ads_read,business_management');
    return `https://www.facebook.com/${this.apiVersion}/dialog/oauth?client_id=${appId}&redirect_uri=${redirectUri}&state=${state}&scope=${scopes}`;
  }

  async exchangeCodeForToken(code: string): Promise<{ accessToken: string; expiresIn?: number }> {
    const appId = this.config.getOrThrow('META_APP_ID');
    const appSecret = this.config.getOrThrow('META_APP_SECRET');
    const redirectUri = this.config.getOrThrow('META_REDIRECT_URI');
    const url = `${this.baseUrl}/oauth/access_token?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${appSecret}&code=${code}`;
    const data = await this.request<{ access_token: string; expires_in?: number }>(url);
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  }

  async getLongLivedToken(shortToken: string): Promise<{ accessToken: string; expiresIn?: number }> {
    const appId = this.config.getOrThrow('META_APP_ID');
    const appSecret = this.config.getOrThrow('META_APP_SECRET');
    const url = `${this.baseUrl}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortToken}`;
    const data = await this.request<{ access_token: string; expires_in?: number }>(url);
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  }

  async getAdAccounts(accessToken: string): Promise<MetaAdAccount[]> {
    if (isMockMeta()) {
      return [{ id: 'act_demo-account', name: 'Demo Ad Account (Local)', account_status: 1 }];
    }
    const data = await this.graphGet<{ data: MetaAdAccount[] }>(
      accessToken,
      'me/adaccounts',
      { fields: 'id,name,account_status', limit: '500' },
    );
    return data.data ?? [];
  }

  async getCampaigns(accessToken: string, adAccountId: string): Promise<MetaCampaign[]> {
    if (isMockMeta()) {
      return [{ id: 'demo-campaign-1', name: 'Demo Campaign', status: 'ACTIVE', objective: 'OUTCOME_TRAFFIC' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: MetaCampaign[] }>(
      accessToken,
      `${accountId}/campaigns`,
      { fields: 'id,name,status,objective', limit: '500' },
    );
    return data.data ?? [];
  }

  async getCampaign(accessToken: string, campaignId: string): Promise<MetaCampaign> {
    if (isMockMeta()) {
      return { id: campaignId, name: 'Demo Campaign', status: 'ACTIVE', objective: 'OUTCOME_TRAFFIC' };
    }
    return this.graphGet<MetaCampaign>(accessToken, campaignId, {
      fields: 'id,name,status,objective',
    });
  }

  async getAdSets(accessToken: string, campaignId: string): Promise<MetaAdSet[]> {
    if (isMockMeta()) {
      return [
        {
          id: 'demo-adset-1',
          name: 'Demo Ad Set',
          status: 'ACTIVE',
          optimization_goal: 'LINK_CLICKS',
          destination_type: 'WEBSITE',
        },
      ];
    }
    const data = await this.graphGet<{ data: MetaAdSet[] }>(
      accessToken,
      `${campaignId}/adsets`,
      { fields: 'id,name,status,optimization_goal,destination_type', limit: '500' },
    );
    return data.data ?? [];
  }

  async getAdSet(accessToken: string, adSetId: string): Promise<MetaAdSet> {
    if (isMockMeta()) {
      return {
        id: adSetId,
        name: 'Demo Ad Set',
        status: 'ACTIVE',
        optimization_goal: 'LINK_CLICKS',
        destination_type: 'WEBSITE',
      };
    }
    return this.graphGet<MetaAdSet>(accessToken, adSetId, {
      fields: 'id,name,status,optimization_goal,destination_type',
    });
  }

  async getInstagramBusinessAccount(
    accessToken: string,
    pageId: string,
  ): Promise<{ id: string; username?: string } | null> {
    if (isMockMeta()) {
      return { id: 'mock-instagram-user-id', username: 'mock_ig' };
    }
    try {
      const data = await this.graphGet<{
        instagram_business_account?: { id: string; username?: string };
      }>(accessToken, pageId, { fields: 'instagram_business_account{id,username}' });
      return data.instagram_business_account ?? null;
    } catch (err) {
      this.logger.warn(
        { pageId, err: (err as Error).message },
        'Could not fetch Instagram business account from Page',
      );
      return null;
    }
  }

  async createCampaign(
    accessToken: string,
    adAccountId: string,
    params: {
      name: string;
      objective: string;
      status: 'ACTIVE' | 'PAUSED';
      specialAdCategories?: string[];
      buyingType?: string;
      /** ABO = ad set budgets; CBO = campaign budget (optional dailyBudget cents) */
      budgetStrategy?: 'CBO' | 'ABO';
      dailyBudget?: number;
      isAdsetBudgetSharingEnabled?: boolean;
    },
  ): Promise<{ id: string }> {
    if (isMockMeta()) {
      return { id: `mock_campaign_${Date.now()}` };
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const body: Record<string, string> = {
      name: params.name,
      objective: params.objective,
      status: params.status,
      buying_type: params.buyingType ?? 'AUCTION',
      special_ad_categories: JSON.stringify(params.specialAdCategories ?? []),
    };

    const useCampaignBudget = params.budgetStrategy === 'CBO' && params.dailyBudget != null;
    if (useCampaignBudget) {
      body.daily_budget = String(params.dailyBudget);
    } else {
      // Required by Meta for ABO (no campaign-level budget)
      const sharing = params.isAdsetBudgetSharingEnabled ?? false;
      body.is_adset_budget_sharing_enabled = sharing ? 'true' : 'false';
    }

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/campaigns`, body);
    return { id: data.id };
  }

  async createAdSet(
    accessToken: string,
    adAccountId: string,
    params: {
      name: string;
      campaignId: string;
      optimizationGoal: string;
      billingEvent?: string;
      dailyBudget?: number;
      lifetimeBudget?: number;
      status: 'ACTIVE' | 'PAUSED';
      targeting: Record<string, unknown>;
      destinationType?: string;
      promotedObject?: Record<string, unknown>;
      /** Default LOWEST_COST_WITHOUT_CAP — automatic bidding without a bid cap */
      bidStrategy?: string;
      bidAmount?: number;
    },
  ): Promise<{ id: string }> {
    if (isMockMeta()) {
      return { id: `mock_adset_${Date.now()}` };
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const bidStrategy = params.bidStrategy ?? 'LOWEST_COST_WITHOUT_CAP';
    const body: Record<string, string> = {
      name: params.name,
      campaign_id: params.campaignId,
      optimization_goal: params.optimizationGoal,
      billing_event: params.billingEvent ?? 'IMPRESSIONS',
      bid_strategy: bidStrategy,
      status: params.status,
      targeting: JSON.stringify(params.targeting),
    };
    if (params.bidAmount != null && bidStrategy !== 'LOWEST_COST_WITHOUT_CAP') {
      body.bid_amount = String(params.bidAmount);
    }
    if (params.dailyBudget) body.daily_budget = String(params.dailyBudget);
    if (params.lifetimeBudget) body.lifetime_budget = String(params.lifetimeBudget);
    // OUTCOME (ODAX) campaigns reject legacy destination_type — omit unless explicitly set
    if (params.destinationType) body.destination_type = params.destinationType;
    if (params.promotedObject && Object.keys(params.promotedObject).length > 0) {
      body.promoted_object = JSON.stringify(params.promotedObject);
    }
    // Meta requires a start time for new ad sets
    body.start_time = String(Math.floor(Date.now() / 1000) + 60);

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/adsets`, body);
    return { id: data.id };
  }

  async getPixels(accessToken: string, adAccountId: string): Promise<{ id: string; name: string }[]> {
    if (isMockMeta()) {
      return [{ id: 'mock_pixel_1', name: 'Demo Pixel' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: { id: string; name: string }[] }>(
      accessToken,
      `${accountId}/adspixels`,
      { fields: 'id,name', limit: '100' },
    );
    return data.data ?? [];
  }

  async getAccountCtaOptions(
    accessToken: string,
    adAccountId: string,
  ): Promise<{ value: string; label: string; source: 'account' | 'default' }[]> {
    const defaults = [...CTA_OPTIONS];
    const found = new Set<string>(defaults);

    if (isMockMeta()) {
      return defaults.map((value) => ({ value, label: formatCtaLabel(value), source: 'default' as const }));
    }

    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    try {
      const res = await this.graphGet<{
        data: Array<{ asset_feed_spec?: string | Record<string, unknown>; object_story_spec?: string | Record<string, unknown> }>;
      }>(accessToken, `${accountId}/adcreatives`, {
        fields: 'asset_feed_spec,object_story_spec',
        limit: '100',
      });
      for (const row of res.data ?? []) {
        this.extractCtaTypesFromCreative(row, found);
      }
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'Could not load CTAs from ad account creatives');
    }

    return Array.from(found)
      .sort()
      .map((value) => ({
        value,
        label: formatCtaLabel(value),
        source: (defaults as readonly string[]).includes(value) ? ('default' as const) : ('account' as const),
      }));
  }

  private extractCtaTypesFromCreative(
    row: { asset_feed_spec?: string | Record<string, unknown>; object_story_spec?: string | Record<string, unknown> },
    found: Set<string>,
  ) {
    const specs = [row.asset_feed_spec, row.object_story_spec].filter(Boolean);
    for (const raw of specs) {
      let spec: Record<string, unknown>;
      try {
        spec = typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : (raw as Record<string, unknown>);
      } catch {
        continue;
      }
      const assetFeed = spec?.asset_feed_spec as Record<string, unknown> | undefined;
      const linkData = (assetFeed?.link_data ?? spec?.link_data) as Record<string, unknown> | undefined;
      const cta = linkData?.call_to_action as { type?: string } | undefined;
      if (cta?.type) found.add(cta.type.toUpperCase());

      const types = (assetFeed?.call_to_action_types ?? spec?.call_to_action_types) as string[] | undefined;
      if (Array.isArray(types)) {
        for (const t of types) found.add(String(t).toUpperCase());
      }

      const videoData = (spec?.video_data ?? assetFeed?.video_data) as Record<string, unknown> | undefined;
      const videoCta = videoData?.call_to_action as { type?: string } | undefined;
      if (videoCta?.type) found.add(videoCta.type.toUpperCase());
    }
  }

  async uploadImage(
    accessToken: string,
    adAccountId: string,
    imageBuffer: Buffer,
    filename: string,
  ): Promise<MetaImageUploadResult> {
    if (isMockMeta()) {
      const hash = createHash('md5').update(imageBuffer).digest('hex').slice(0, 16);
      return { hash: `mock_${hash}_${filename}` };
    }
    if (!imageBuffer?.length) {
      throw new Error(`Empty image buffer for ${filename}`);
    }

    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const response = await this.graphPost<{ images: Record<string, { hash: string }> }>(
      accessToken,
      `${accountId}/adimages`,
      {
        bytes: imageBuffer.toString('base64'),
        name: filename,
      },
    );

    const hashes = Object.values(response.images ?? {});
    if (!hashes[0]?.hash) throw new Error('Image upload failed: no hash returned');
    return { hash: hashes[0].hash };
  }

  async createAdCreative(
    accessToken: string,
    adAccountId: string,
    params: PlacementCreativeInput & { name: string },
  ): Promise<MetaCreativeResult> {
    if (isMockMeta()) {
      const mockPayload = buildPlacementCreativePayload(params);
      const validation = validatePlacementCreativePayload(
        mockPayload.object_story_spec,
        mockPayload.asset_feed_spec,
      );
      this.logger.log({
        msg: 'Meta creative payload (mock)',
        creativeName: params.name,
        generatedMetaPayload: mockPayload,
        objectStorySpec: mockPayload.object_story_spec,
        assetFeedSpec: mockPayload.asset_feed_spec,
        childAttachmentsCount: validation.childAttachmentsCount,
        interactiveComponentsSpecCount: validation.interactiveComponentsSpecCount,
      });
      return { id: `mock_creative_${Date.now()}` };
    }

    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const { object_story_spec, asset_feed_spec } = buildPlacementCreativePayload(params);
    const validation = validatePlacementCreativePayload(object_story_spec, asset_feed_spec);

    const generatedMetaPayload = {
      name: params.name,
      object_story_spec,
      asset_feed_spec,
    };

    this.logger.log({
      msg: 'Meta creative payload',
      creativeName: params.name,
      generatedMetaPayload,
      objectStorySpec: object_story_spec,
      assetFeedSpec: asset_feed_spec,
      childAttachmentsCount: validation.childAttachmentsCount,
      interactiveComponentsSpecCount: validation.interactiveComponentsSpecCount,
    });

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/adcreatives`, {
      name: params.name,
      object_story_spec: JSON.stringify(object_story_spec),
      asset_feed_spec: JSON.stringify(asset_feed_spec),
    });
    return { id: data.id };
  }

  async createAd(
    accessToken: string,
    adAccountId: string,
    params: { name: string; adSetId: string; creativeId: string; status: 'ACTIVE' | 'PAUSED' },
  ): Promise<MetaAdResult> {
    if (isMockMeta()) {
      return { id: `mock_ad_${Date.now()}` };
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/ads`, {
      name: params.name,
      adset_id: params.adSetId,
      creative: JSON.stringify({ creative_id: params.creativeId }),
      status: params.status,
    });
    return { id: data.id };
  }

  private async graphGet<T>(accessToken: string, path: string, query: Record<string, string> = {}): Promise<T> {
    const params = new URLSearchParams({ access_token: accessToken, ...query });
    const url = `${this.baseUrl}/${path}?${params}`;
    return this.request<T>(url);
  }

  private async graphPost<T>(
    accessToken: string,
    path: string,
    body: Record<string, string>,
  ): Promise<T> {
    await this.rateLimit();
    const params = new URLSearchParams({ access_token: accessToken, ...body });
    const url = `${this.baseUrl}/${path}`;
    return withExponentialRetry(
      async () => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
        });
        const json = await res.json();
        if (!res.ok) {
          const err = new Error(JSON.stringify(json));
          (err as { code?: number }).code = res.status;
          throw err;
        }
        this.logger.debug({ path, status: res.status }, 'Meta API POST success');
        return json as T;
      },
      { retryOn: (e) => isRateLimitError(e) || isNetworkError(e) },
    );
  }

  private async request<T>(url: string): Promise<T> {
    await this.rateLimit();
    return withExponentialRetry(
      async () => {
        const res = await fetch(url);
        const json = await res.json();
        if (!res.ok) {
          const err = new Error(JSON.stringify(json));
          (err as { code?: number }).code = res.status;
          throw err;
        }
        return json as T;
      },
      { retryOn: (e) => isRateLimitError(e) || isNetworkError(e) },
    );
  }

  private async rateLimit(): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.lastRequestAt;
    if (elapsed < this.minRequestIntervalMs) {
      await new Promise((r) => setTimeout(r, this.minRequestIntervalMs - elapsed));
    }
    this.lastRequestAt = Date.now();
  }
}

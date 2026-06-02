import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { withExponentialRetry, isRateLimitError, isNetworkError } from '../../common/utils/retry.util';
import { isMockMeta } from '../../config/local.config';

export interface MetaAdAccount {
  id: string;
  name: string;
  account_status?: number;
}

export interface MetaCampaign {
  id: string;
  name: string;
  status: string;
}

export interface MetaAdSet {
  id: string;
  name: string;
  status: string;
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
      return [{ id: 'demo-campaign-1', name: 'Demo Campaign', status: 'ACTIVE' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: MetaCampaign[] }>(
      accessToken,
      `${accountId}/campaigns`,
      { fields: 'id,name,status', limit: '500' },
    );
    return data.data ?? [];
  }

  async getAdSets(accessToken: string, campaignId: string): Promise<MetaAdSet[]> {
    if (isMockMeta()) {
      return [{ id: 'demo-adset-1', name: 'Demo Ad Set', status: 'ACTIVE' }];
    }
    const data = await this.graphGet<{ data: MetaAdSet[] }>(
      accessToken,
      `${campaignId}/adsets`,
      { fields: 'id,name,status', limit: '500' },
    );
    return data.data ?? [];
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
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('access_token', accessToken);
    form.append('filename', filename);
    form.append('bytes', imageBuffer, { filename });

    const url = `${this.baseUrl}/${accountId}/adimages`;
    await this.rateLimit();
    const response = await withExponentialRetry(
      async () => {
        const res = await fetch(url, { method: 'POST', body: form as unknown as BodyInit });
        const json = await res.json();
        if (!res.ok) {
          const err = new Error(JSON.stringify(json));
          (err as { code?: number }).code = res.status;
          throw err;
        }
        return json as { images: Record<string, { hash: string }> };
      },
      { retryOn: (e) => isRateLimitError(e) || isNetworkError(e) },
    );

    const hashes = Object.values(response.images ?? {});
    if (!hashes[0]?.hash) throw new Error('Image upload failed: no hash returned');
    return { hash: hashes[0].hash };
  }

  async createAdCreative(
    accessToken: string,
    adAccountId: string,
    params: {
      name: string;
      pageId: string;
      link: string;
      message: string;
      headline: string;
      description: string;
      callToAction: string;
      imageHashes: { square: string; story: string; landscape: string };
    },
  ): Promise<MetaCreativeResult> {
    if (isMockMeta()) {
      return { id: `mock_creative_${Date.now()}` };
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const objectStorySpec = {
      page_id: params.pageId,
      link_data: {
        link: params.link,
        message: params.message,
        name: params.headline,
        description: params.description,
        call_to_action: { type: params.callToAction, value: { link: params.link } },
        image_hash: params.imageHashes.landscape,
        child_attachments: [
          { image_hash: params.imageHashes.square, link: params.link },
          { image_hash: params.imageHashes.story, link: params.link },
        ],
      },
    };

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/adcreatives`, {
      name: params.name,
      object_story_spec: JSON.stringify(objectStorySpec),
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

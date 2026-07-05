import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac } from 'crypto';
import {
  withExponentialRetry,
  isMetaRateLimitError,
  isNetworkError,
  META_RATE_LIMIT_BACKOFF_MS,
} from '../../common/utils/retry.util';
import { isMockMeta } from '../../config/local.config';
import { MetaRateLimitManager } from './meta-rate-limit-manager.service';
import { CTA_OPTIONS, formatCtaLabel, META_FACEBOOK_LOGIN_SCOPES } from '@bulk-ads/shared';
import {
  buildPlacementCreativePayload,
  validatePlacementCreativePayload,
  resolveCreativePlacementMode,
  type PlacementCreativeInput,
} from './meta-creative.builder';

export interface MetaAdAccount {
  id: string;
  name: string;
  account_status?: number;
  currency?: string;
  timezone_name?: string;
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

export interface MetaAppCredentials {
  appId: string;
  appSecret: string;
}

export interface MetaInsightsRow {
  date_start?: string;
  date_stop?: string;
  campaign_id?: string;
  campaign_name?: string;
  ad_id?: string;
  ad_name?: string;
  impressions?: string;
  clicks?: string;
  spend?: string;
  reach?: string;
  frequency?: string;
  cpc?: string;
  cpm?: string;
  ctr?: string;
  inline_link_clicks?: string;
  cost_per_inline_link_click?: string;
}

export interface MetaPageInsightMetric {
  name: string;
  title?: string;
  period?: string;
  values: Array<{ value?: number; end_time?: string }>;
}

/** Marketing API + Page Insights field sets used by the dashboard */
export const META_AD_INSIGHTS_FIELDS =
  'impressions,clicks,spend,reach,frequency,cpc,cpm,ctr,inline_link_clicks,cost_per_inline_link_click,date_start,date_stop';

/** Meta deprecated page_impressions, page_engaged_users, page_fans — use current equivalents. */
export const META_PAGE_INSIGHTS_METRICS = [
  'page_views',
  'page_post_engagements',
  'page_follows',
] as const;

/** Fallback metric sets when combined request fails (invalid / deprecated metric in bundle). */
const META_PAGE_INSIGHTS_FALLBACK_SETS: readonly string[] = [
  META_PAGE_INSIGHTS_METRICS.join(','),
  'page_post_engagements,page_follows',
  'page_post_engagements',
  'page_follows',
];

export type MetaInsightsDatePreset =
  | 'today'
  | 'yesterday'
  | 'last_3d'
  | 'last_7d'
  | 'last_14d'
  | 'last_15d'
  | 'last_28d'
  | 'last_30d'
  | 'last_90d'
  | 'this_month'
  | 'last_month';

const META_SUPPORTED_DATE_PRESETS = new Set<string>([
  'today',
  'yesterday',
  'last_3d',
  'last_7d',
  'last_14d',
  'last_28d',
  'last_30d',
  'last_90d',
  'this_month',
  'last_month',
  'this_quarter',
  'maximum',
  'data_maximum',
  'last_week_mon_sun',
  'last_week_sun_sat',
  'last_quarter',
  'last_year',
  'this_week_mon_today',
  'this_week_sun_today',
  'this_year',
]);

const META_DATE_PRESET_ALIASES: Record<string, MetaInsightsDatePreset> = {
  last_15d: 'last_14d',
};

export function normalizeMetaInsightsDatePreset(
  preset: MetaInsightsDatePreset | string,
): MetaInsightsDatePreset {
  const aliased = META_DATE_PRESET_ALIASES[preset] ?? preset;
  if (META_SUPPORTED_DATE_PRESETS.has(aliased)) {
    return aliased as MetaInsightsDatePreset;
  }
  return 'last_7d';
}

export interface MetaInsightsTimeRange {
  since: string;
  until: string;
}

@Injectable()
export class MetaApiService {
  private readonly logger = new Logger(MetaApiService.name);
  private readonly apiVersion: string;
  private readonly baseUrl: string;
  private readonly maxRetries: number;

  constructor(
    private config: ConfigService,
    private rateLimitManager: MetaRateLimitManager,
  ) {
    this.apiVersion = config.get('META_API_VERSION', 'v21.0');
    this.baseUrl = `https://graph.facebook.com/${this.apiVersion}`;
    this.maxRetries = parseInt(config.get('META_MAX_RETRIES', '5'), 10);
  }

  /**
   * Fetch the list of permissions the user has actually granted to the app
   * via GET /me/permissions. This is the authoritative source — it shows the
   * exact granted/declined state for every permission, including ones that
   * debug_token may not list (e.g. ads_management).
   */
  async getGrantedPermissions(
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<{ permission: string; status: 'granted' | 'declined' }[]> {
    if (isMockMeta()) {
      return [
        { permission: 'pages_show_list', status: 'granted' },
        { permission: 'pages_read_engagement', status: 'granted' },
        { permission: 'read_insights', status: 'granted' },
        { permission: 'business_management', status: 'granted' },
        { permission: 'ads_read', status: 'granted' },
        { permission: 'ads_management', status: 'granted' },
        { permission: 'instagram_basic', status: 'granted' },
        { permission: 'public_profile', status: 'granted' },
      ];
    }
    const data = await this.graphGet<{
      data: { permission: string; status: string }[];
    }>(accessToken, 'me/permissions', {}, credentials);
    return (data.data ?? []).map((p) => ({
      permission: p.permission,
      status: p.status === 'granted' ? 'granted' : 'declined',
    }));
  }

  async validateAccessToken(
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<{ id: string; name?: string }> {
    if (isMockMeta()) {
      return { id: 'mock-user', name: 'Mock User' };
    }
    const data = await this.graphGet<{ id: string; name?: string }>(
      accessToken,
      'me',
      { fields: 'id,name' },
      credentials,
    );
    return data;
  }

  getOAuthScopes(): string[] {
    return [...META_FACEBOOK_LOGIN_SCOPES];
  }

  /** @deprecated Server OAuth removed — use Firebase Auth + POST /auth/facebook */
  getOAuthUrl(state: string, redirectUri?: string): string {
    const appId = this.config.getOrThrow('META_APP_ID');
    const uri = encodeURIComponent(redirectUri ?? this.config.get('META_CALLBACK_URL', ''));
    const scopes = encodeURIComponent(this.getOAuthScopes().join(','));
    return `https://www.facebook.com/${this.apiVersion}/dialog/oauth?client_id=${appId}&redirect_uri=${uri}&state=${state}&scope=${scopes}&response_type=code`;
  }

  /**
   * Validate a user access token via Graph debug_token (uses app_id|app_secret, not appsecret_proof).
   */
  async inspectAccessToken(
    userAccessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<{
    isValid: boolean;
    userId?: string;
    appId?: string;
    expiresAt?: number;
    scopes?: string[];
  }> {
    if (isMockMeta()) {
      return { isValid: true, userId: 'mock-fb-user', appId: 'mock-app' };
    }

    const { appId, appSecret } = this.resolveAppCredentials(credentials);
    const params = new URLSearchParams({
      input_token: userAccessToken,
      access_token: `${appId}|${appSecret}`,
    });
    const url = `${this.baseUrl}/debug_token?${params}`;
    const data = await this.request<{
      data?: {
        is_valid?: boolean;
        user_id?: string;
        app_id?: string;
        expires_at?: number;
        scopes?: string[];
      };
    }>(url);

    const payload = data.data;
    return {
      isValid: Boolean(payload?.is_valid),
      userId: payload?.user_id,
      appId: payload?.app_id,
      expiresAt: payload?.expires_at,
      scopes: payload?.scopes,
    };
  }

  async getUserProfile(
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<{
    id: string;
    name?: string;
    email?: string;
    picture?: { data?: { url?: string } };
  }> {
    if (isMockMeta()) {
      return {
        id: 'mock-fb-user',
        name: 'Mock Facebook User',
        email: 'mock@facebook.local',
        picture: { data: { url: undefined } },
      };
    }
    return this.graphGet(
      accessToken,
      'me',
      { fields: 'id,name,email,picture.type(large)' },
      credentials,
    );
  }

  async getFacebookPages(
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<Array<{ id: string; name: string; category?: string; access_token?: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-page-id', name: 'Demo Page', category: 'Business' }];
    }
    const data = await this.graphGet<{
      data: Array<{ id: string; name: string; category?: string; access_token?: string }>;
    }>(
      accessToken,
      'me/accounts',
      { fields: 'id,name,category,access_token', limit: '500' },
      credentials,
    );
    return data.data ?? [];
  }

  async getBusinesses(
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<Array<{ id: string; name: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-business-id', name: 'Demo Business Manager' }];
    }
    const data = await this.graphGet<{ data: Array<{ id: string; name: string }> }>(
      accessToken,
      'me/businesses',
      { fields: 'id,name', limit: '500' },
      credentials,
    );
    return data.data ?? [];
  }

  async refreshLongLivedToken(
    currentToken: string,
  ): Promise<{ accessToken: string; expiresIn?: number }> {
    if (isMockMeta()) {
      return { accessToken: currentToken, expiresIn: 60 * 24 * 60 * 60 };
    }
    const appId = this.config.getOrThrow('META_APP_ID');
    const appSecret = this.config.getOrThrow('META_APP_SECRET');
    const url = `${this.baseUrl}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${currentToken}`;
    const data = await this.request<{ access_token: string; expires_in?: number }>(url);
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  }

  async exchangeCodeForToken(
    code: string,
    redirectUri?: string,
    credentials?: MetaAppCredentials,
  ): Promise<{ accessToken: string; expiresIn?: number }> {
    const { appId, appSecret } = this.resolveAppCredentials(credentials);
    const redirect =
      redirectUri ??
      this.config.get('META_CALLBACK_URL') ??
      this.config.get('META_REDIRECT_URI') ??
      '';
    const url = `${this.baseUrl}/oauth/access_token?client_id=${appId}&redirect_uri=${encodeURIComponent(redirect)}&client_secret=${appSecret}&code=${code}`;
    const data = await this.request<{ access_token: string; expires_in?: number }>(url);
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  }

  async getLongLivedToken(
    shortToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<{ accessToken: string; expiresIn?: number }> {
    const { appId, appSecret } = this.resolveAppCredentials(credentials);
    const url = `${this.baseUrl}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortToken}`;
    const data = await this.request<{ access_token: string; expires_in?: number }>(url);
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  }

  async getAdAccounts(
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): Promise<MetaAdAccount[]> {
    if (isMockMeta()) {
      return [{ id: 'act_demo-account', name: 'Demo Ad Account (Local)', account_status: 1 }];
    }

    // Step 1: Fetch ad accounts directly accessible by the user (/me/adaccounts)
    let directAccounts: MetaAdAccount[] = [];
    try {
      const data = await this.graphGet<{ data: MetaAdAccount[] }>(
        accessToken,
        'me/adaccounts',
        { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
        credentials,
      );
      directAccounts = data.data ?? [];
      this.logger.log(
        {
          endpoint: 'me/adaccounts',
          rawCount: directAccounts.length,
          rawStatuses: directAccounts.map((a) => ({
            id: a.id,
            name: a.name,
            account_status: a.account_status,
          })),
        },
        '[AdAccounts] Raw /me/adaccounts response',
      );
    } catch (err) {
      this.logger.warn(
        { err: (err as Error).message },
        '[AdAccounts] /me/adaccounts fetch failed',
      );
    }

    // Step 2: Fetch business-owned and client ad accounts via Business Managers
    let businessAccounts: MetaAdAccount[] = [];
    try {
      const bizData = await this.graphGet<{ data: Array<{ id: string; name: string }> }>(
        accessToken,
        'me/businesses',
        { fields: 'id,name', limit: '500' },
        credentials,
      );
      const businesses = bizData.data ?? [];
      this.logger.log(
        { businessCount: businesses.length, businesses: businesses.map((b) => ({ id: b.id, name: b.name })) },
        '[AdAccounts] Businesses found for user',
      );

      for (const biz of businesses) {
        // Owned ad accounts (this business owns them)
        try {
          const ownedData = await this.graphGet<{ data: MetaAdAccount[] }>(
            accessToken,
            `${biz.id}/owned_ad_accounts`,
            { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
            credentials,
          );
          const owned = ownedData.data ?? [];
          this.logger.log(
            {
              businessId: biz.id,
              businessName: biz.name,
              endpoint: `${biz.id}/owned_ad_accounts`,
              count: owned.length,
              accounts: owned.map((a) => ({ id: a.id, name: a.name, account_status: a.account_status })),
            },
            '[AdAccounts] Business owned_ad_accounts response',
          );
          businessAccounts.push(...owned);
        } catch (err) {
          this.logger.warn(
            { businessId: biz.id, err: (err as Error).message },
            '[AdAccounts] owned_ad_accounts fetch failed for business',
          );
        }

        // Client ad accounts (this business manages them as agency)
        try {
          const clientData = await this.graphGet<{ data: MetaAdAccount[] }>(
            accessToken,
            `${biz.id}/client_ad_accounts`,
            { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
            credentials,
          );
          const clients = clientData.data ?? [];
          this.logger.log(
            {
              businessId: biz.id,
              businessName: biz.name,
              endpoint: `${biz.id}/client_ad_accounts`,
              count: clients.length,
              accounts: clients.map((a) => ({ id: a.id, name: a.name, account_status: a.account_status })),
            },
            '[AdAccounts] Business client_ad_accounts response',
          );
          businessAccounts.push(...clients);
        } catch (err) {
          this.logger.warn(
            { businessId: biz.id, err: (err as Error).message },
            '[AdAccounts] client_ad_accounts fetch failed for business',
          );
        }
      }
    } catch (err) {
      this.logger.warn(
        { err: (err as Error).message },
        '[AdAccounts] me/businesses fetch failed — skipping business-level ad account lookup',
      );
    }

    // Merge and deduplicate by account ID
    const seen = new Set<string>();
    const merged: MetaAdAccount[] = [];
    for (const account of [...directAccounts, ...businessAccounts]) {
      const normalizedId = account.id.replace(/^act_/, '');
      if (!seen.has(normalizedId)) {
        seen.add(normalizedId);
        merged.push(account);
      }
    }

    this.logger.log(
      {
        directCount: directAccounts.length,
        businessCount: businessAccounts.length,
        mergedCount: merged.length,
        allStatuses: merged.map((a) => ({
          id: a.id,
          name: a.name,
          account_status: a.account_status,
        })),
      },
      '[AdAccounts] Final merged ad accounts before status filter',
    );

    return merged;
  }

  /**
   * Raw paginated GET — used by the diagnostic service to call arbitrary
   * Graph API edges and get back the raw response without any filtering.
   */
  async rawGraphGet<T>(
    accessToken: string,
    path: string,
    query: Record<string, string> = {},
    credentials?: MetaAppCredentials,
    metaAccountId?: string,
  ): Promise<T> {
    return this.graphGet<T>(accessToken, path, query, credentials, metaAccountId);
  }

  /**
   * Ads Insights API — account-level performance (requires ads_read or ads_management).
   * @see GET /act_{ad-account-id}/insights
   */
  async getAdAccountInsights(
    accessToken: string,
    adAccountId: string,
    options: {
      datePreset?: MetaInsightsDatePreset;
      timeRange?: MetaInsightsTimeRange;
      timeIncrement?: number;
      credentials?: MetaAppCredentials;
    } = {},
  ): Promise<MetaInsightsRow[]> {
    const datePreset = normalizeMetaInsightsDatePreset(options.datePreset ?? 'last_7d');
    if (isMockMeta()) {
      return this.mockInsightsSeries(datePreset, options.timeIncrement ?? 1);
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const query: Record<string, string> = {
      fields: META_AD_INSIGHTS_FIELDS,
      limit: '500',
    };
    if (options.timeRange) {
      query.time_range = JSON.stringify(options.timeRange);
    } else {
      query.date_preset = datePreset;
    }
    if (options.timeIncrement != null) {
      query.time_increment = String(options.timeIncrement);
    }
    const data = await this.graphGet<{ data: MetaInsightsRow[] }>(
      accessToken,
      `${accountId}/insights`,
      query,
      options.credentials,
      adAccountId,
    );
    return data.data ?? [];
  }

  async getAdLevelInsights(
    accessToken: string,
    adAccountId: string,
    options: {
      datePreset?: MetaInsightsDatePreset;
      timeRange?: MetaInsightsTimeRange;
      limit?: number;
      credentials?: MetaAppCredentials;
    } = {},
  ): Promise<MetaInsightsRow[]> {
    const datePreset = normalizeMetaInsightsDatePreset(options.datePreset ?? 'last_7d');
    if (isMockMeta()) {
      return [
        {
          campaign_name: 'Demo Campaign',
          impressions: '5000',
          clicks: '120',
          spend: '45.00',
          ctr: '2.4',
          cpc: '0.38',
          cpm: '9.00',
          frequency: '1.8',
        },
      ];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const query: Record<string, string> = {
      fields:
        'ad_id,ad_name,campaign_id,campaign_name,impressions,clicks,spend,reach,ctr,cpc,cpm,frequency,inline_link_clicks',
      level: 'ad',
      limit: String(options.limit ?? 500),
    };
    if (options.timeRange) {
      query.time_range = JSON.stringify(options.timeRange);
    } else {
      query.date_preset = datePreset;
    }
    const data = await this.graphGet<{ data: MetaInsightsRow[] }>(
      accessToken,
      `${accountId}/insights`,
      query,
      options.credentials,
      adAccountId,
    );
    return data.data ?? [];
  }

  async updateCampaign(
    accessToken: string,
    campaignId: string,
    params: { name?: string; status?: 'ACTIVE' | 'PAUSED'; dailyBudget?: number },
  ): Promise<{ success: boolean }> {
    if (isMockMeta()) return { success: true };
    const body: Record<string, string> = {};
    if (params.name) body.name = params.name;
    if (params.status) body.status = params.status;
    if (params.dailyBudget != null) body.daily_budget = String(params.dailyBudget);
    await this.graphPost(accessToken, campaignId, body);
    return { success: true };
  }

  async updateAdSet(
    accessToken: string,
    adSetId: string,
    params: {
      name?: string;
      status?: 'ACTIVE' | 'PAUSED';
      dailyBudget?: number;
      lifetimeBudget?: number;
    },
  ): Promise<{ success: boolean }> {
    if (isMockMeta()) return { success: true };
    const body: Record<string, string> = {};
    if (params.name) body.name = params.name;
    if (params.status) body.status = params.status;
    if (params.dailyBudget != null) body.daily_budget = String(params.dailyBudget);
    if (params.lifetimeBudget != null) body.lifetime_budget = String(params.lifetimeBudget);
    await this.graphPost(accessToken, adSetId, body);
    return { success: true };
  }

  /**
   * Campaign-level insights for the ad account (requires ads_read or ads_management).
   */
  async getAdAccountCampaignInsights(
    accessToken: string,
    adAccountId: string,
    options: {
      datePreset?: MetaInsightsDatePreset;
      timeRange?: MetaInsightsTimeRange;
      limit?: number;
      credentials?: MetaAppCredentials;
    } = {},
  ): Promise<MetaInsightsRow[]> {
    const datePreset = normalizeMetaInsightsDatePreset(options.datePreset ?? 'last_7d');
    if (isMockMeta()) {
      return [
        {
          campaign_id: 'mock-campaign-1',
          campaign_name: 'Demo Campaign',
          impressions: '12450',
          clicks: '380',
          spend: '156.42',
          reach: '9800',
          ctr: '3.05',
        },
        {
          campaign_id: 'mock-campaign-2',
          campaign_name: 'Retargeting',
          impressions: '8200',
          clicks: '210',
          spend: '98.10',
          reach: '6100',
          ctr: '2.56',
        },
      ];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const query: Record<string, string> = {
      fields: 'campaign_id,campaign_name,impressions,clicks,spend,reach,ctr,cpc,cpm,frequency,inline_link_clicks',
      level: 'campaign',
      limit: String(options.limit ?? 25),
    };
    if (options.timeRange) {
      query.time_range = JSON.stringify(options.timeRange);
    } else {
      query.date_preset = datePreset;
    }
    const data = await this.graphGet<{ data: MetaInsightsRow[] }>(
      accessToken,
      `${accountId}/insights`,
      query,
      options.credentials,
      adAccountId,
    );
    return data.data ?? [];
  }

  /**
   * Facebook Page Insights (requires read_insights + pages_read_engagement).
   * @see GET /{page-id}/insights
   */
  async getPageInsights(
    accessToken: string,
    pageId: string,
    options: {
      datePreset?: MetaInsightsDatePreset;
      credentials?: MetaAppCredentials;
    } = {},
  ): Promise<MetaPageInsightMetric[]> {
    const datePreset = normalizeMetaInsightsDatePreset(options.datePreset ?? 'last_7d');
    if (isMockMeta()) {
      const days =
        datePreset === 'last_30d' || datePreset === 'last_90d'
          ? 7
          : datePreset === 'last_28d' || datePreset === 'last_14d'
            ? 7
            : 7;
      const now = new Date();
      const mk = (base: number) =>
        Array.from({ length: days }, (_, i) => {
          const d = new Date(now);
          d.setDate(d.getDate() - (days - 1 - i));
          return { value: base + i * 12, end_time: d.toISOString() };
        });
      return [
        { name: 'page_views', period: 'day', values: mk(800) },
        { name: 'page_post_engagements', period: 'day', values: mk(45) },
        { name: 'page_follows', period: 'day', values: mk(5200) },
      ];
    }

    for (const metricSet of META_PAGE_INSIGHTS_FALLBACK_SETS) {
      try {
        const data = await this.graphGet<{ data: MetaPageInsightMetric[] }>(
          accessToken,
          `${pageId}/insights`,
          {
            metric: metricSet,
            period: 'day',
            date_preset: datePreset,
          },
          options.credentials,
        );
        if (data.data?.length) return data.data;
      } catch (err) {
        this.logger.debug(
          { pageId, metricSet, err: (err as Error).message },
          'Page insights metric set failed — trying fallback',
        );
      }
    }

    const byName = new Map<string, MetaPageInsightMetric>();
    for (const metric of META_PAGE_INSIGHTS_METRICS) {
      try {
        const data = await this.graphGet<{ data: MetaPageInsightMetric[] }>(
          accessToken,
          `${pageId}/insights`,
          {
            metric,
            period: 'day',
            date_preset: datePreset,
          },
          options.credentials,
        );
        for (const row of data.data ?? []) {
          byName.set(row.name, row);
        }
      } catch (err) {
        this.logger.debug(
          { pageId, metric, err: (err as Error).message },
          'Page insights single metric unavailable',
        );
      }
    }

    return [...byName.values()];
  }

  private mockInsightsSeries(datePreset: MetaInsightsDatePreset, timeIncrement: number): MetaInsightsRow[] {
    const days =
      datePreset === 'last_30d' || datePreset === 'last_month'
        ? 30
        : datePreset === 'last_14d'
          ? 14
          : datePreset === 'today' || datePreset === 'yesterday'
            ? 1
            : 7;
    if (timeIncrement <= 0) {
      return [
        {
          impressions: String(days * 1800),
          clicks: String(days * 52),
          spend: String((days * 18.5).toFixed(2)),
          reach: String(days * 1400),
          ctr: '2.89',
        },
      ];
    }
    const rows: MetaInsightsRow[] = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      rows.push({
        date_start: key,
        date_stop: key,
        impressions: String(1500 + i * 40),
        clicks: String(40 + (i % 5) * 3),
        spend: String((15 + i * 0.8).toFixed(2)),
        reach: String(1200 + i * 30),
        ctr: '2.75',
      });
    }
    return rows;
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
      undefined,
      adAccountId,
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
    credentials?: MetaAppCredentials,
  ): Promise<{ id: string; username?: string } | null> {
    if (isMockMeta()) {
      return { id: 'mock-instagram-user-id', username: 'mock_ig' };
    }
    try {
      const data = await this.graphGet<{
        instagram_business_account?: { id: string; username?: string };
      }>(
        accessToken,
        pageId,
        { fields: 'instagram_business_account{id,username}' },
        credentials,
      );
      return data.instagram_business_account ?? null;
    } catch (err) {
      this.logger.warn(
        { pageId, err: (err as Error).message },
        'Could not fetch Instagram business account from Page',
      );
      return null;
    }
  }

  async listAdAccountPromotePages(
    accessToken: string,
    adAccountId: string,
    credentials?: MetaAppCredentials,
  ): Promise<Array<{ id: string; name?: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-page-id', name: 'Mock Page' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: Array<{ id: string; name?: string }> }>(
      accessToken,
      `${accountId}/promote_pages`,
      { fields: 'id,name', limit: '500' },
      credentials,
      adAccountId,
    );
    return data.data ?? [];
  }

  async listAdAccountInstagramAccounts(
    accessToken: string,
    adAccountId: string,
    credentials?: MetaAppCredentials,
  ): Promise<Array<{ id: string; username?: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-instagram-user-id', username: 'mock_ig' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: Array<{ id: string; username?: string }> }>(
      accessToken,
      `${accountId}/instagram_accounts`,
      { fields: 'id,username', limit: '500' },
      credentials,
      adAccountId,
    );
    return data.data ?? [];
  }

  async getNodeBusiness(
    accessToken: string,
    nodeId: string,
    credentials?: MetaAppCredentials,
  ): Promise<{ id: string; name?: string } | null> {
    if (isMockMeta()) {
      return { id: 'mock-business-id', name: 'Mock Business' };
    }
    try {
      const data = await this.graphGet<{ business?: { id: string; name?: string } }>(
        accessToken,
        nodeId,
        { fields: 'business{id,name}' },
        credentials,
      );
      return data.business ?? null;
    } catch (err) {
      this.logger.debug(
        { nodeId, err: (err as Error).message },
        'Could not read business field from Meta node',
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

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/campaigns`, body, undefined, adAccountId);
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

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/adsets`, body, undefined, adAccountId);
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
      undefined,
      adAccountId,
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
      }, undefined, adAccountId);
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
      undefined,
      adAccountId,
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
    const placementMode = resolveCreativePlacementMode(params);
    const validation = validatePlacementCreativePayload(object_story_spec, asset_feed_spec);

    const generatedMetaPayload = {
      name: params.name,
      placementMode,
      object_story_spec,
      asset_feed_spec,
    };

    this.logger.log({
      msg: 'Meta creative payload',
      creativeName: params.name,
      placementMode,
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
    }, undefined, adAccountId);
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
    }, undefined, adAccountId);
    return { id: data.id };
  }

  private resolveAppCredentials(credentials?: MetaAppCredentials): MetaAppCredentials {
    if (credentials?.appId && credentials?.appSecret) {
      return credentials;
    }
    const appId = this.config.get<string>('META_APP_ID')?.trim();
    const appSecret = this.config.get<string>('META_APP_SECRET')?.trim();
    if (!appId || !appSecret) {
      throw new Error('META_APP_ID and META_APP_SECRET are not configured');
    }
    return { appId, appSecret };
  }

  private resolveAppSecretForProof(credentials?: MetaAppCredentials): string | undefined {
    return (
      credentials?.appSecret?.trim() ||
      this.config.get<string>('META_APP_SECRET')?.trim() ||
      undefined
    );
  }

  private appSecretProof(accessToken: string, appSecret: string): string {
    return createHmac('sha256', appSecret).update(accessToken).digest('hex');
  }

  private appendGraphAuthParams(
    params: URLSearchParams,
    accessToken: string,
    credentials?: MetaAppCredentials,
  ): void {
    params.set('access_token', accessToken);
    const appSecret = this.resolveAppSecretForProof(credentials);
    if (appSecret) {
      params.set('appsecret_proof', this.appSecretProof(accessToken, appSecret));
    }
  }

  private isInvalidAppSecretProofError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    return msg.includes('appsecret_proof') || msg.includes('Invalid appsecret_proof');
  }

  private async graphGet<T>(
    accessToken: string,
    path: string,
    query: Record<string, string> = {},
    credentials?: MetaAppCredentials,
    metaAccountId?: string,
  ): Promise<T> {
    const params = new URLSearchParams(query);
    this.appendGraphAuthParams(params, accessToken, credentials);
    const url = `${this.baseUrl}/${path}?${params}`;
    try {
      return await this.request<T>(url, { path, metaAccountId });
    } catch (err) {
      if (!this.isInvalidAppSecretProofError(err)) throw err;
      this.logger.warn({ path }, 'Graph GET failed appsecret_proof; retrying without proof');
      const fallback = new URLSearchParams(query);
      fallback.set('access_token', accessToken);
      return this.request<T>(`${this.baseUrl}/${path}?${fallback}`, { path, metaAccountId });
    }
  }

  private async graphPost<T>(
    accessToken: string,
    path: string,
    body: Record<string, string>,
    credentials?: MetaAppCredentials,
    metaAccountId?: string,
  ): Promise<T> {
    const params = new URLSearchParams(body);
    this.appendGraphAuthParams(params, accessToken, credentials);
    const url = `${this.baseUrl}/${path}`;
    return this.request<T>(url, { method: 'POST', path, metaAccountId, isPost: true, postBody: params.toString() });
  }

  private async request<T>(
    url: string,
    meta?: { method?: string; path?: string; metaAccountId?: string; isPost?: boolean; postBody?: string },
  ): Promise<T> {
    const path = meta?.path ?? this.extractPathFromUrl(url);
    const accountKey = this.rateLimitManager.resolveAccountKey(path, meta?.metaAccountId);
    const limiter = this.rateLimitManager.forAccount(accountKey);

    return limiter.schedule(
      () =>
        this.executeWithRetry<T>(
          async () => {
            const res = await fetch(url, {
              method: meta?.method ?? 'GET',
              ...(meta?.isPost
                ? {
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: meta.postBody,
                  }
                : {}),
            });
            return this.parseGraphResponse<T>(res, path, accountKey);
          },
          path,
          limiter,
        ),
      { path },
    );
  }

  private async executeWithRetry<T>(
    fn: () => Promise<T>,
    path: string,
    limiter: ReturnType<MetaRateLimitManager['forAccount']>,
  ): Promise<T> {
    return withExponentialRetry(fn, {
      maxAttempts: this.maxRetries,
      backoffScheduleMs: [...META_RATE_LIMIT_BACKOFF_MS],
      retryOn: (e) => isMetaRateLimitError(e) || isNetworkError(e),
      onRetry: (attempt, error, delayMs) => {
        limiter.recordRetry();
        this.logger.warn(
          { path, attempt, delayMs, error: String((error as Error)?.message ?? error).slice(0, 200) },
          'Meta API retry scheduled',
        );
      },
    });
  }

  private async parseGraphResponse<T>(res: Response, path: string, accountKey: string): Promise<T> {
    this.rateLimitManager.forAccount(accountKey).recordResponseHeaders(res.headers);
    const json = await res.json();
    if (!res.ok) {
      const err = new Error(JSON.stringify(json));
      (err as { code?: number }).code = res.status;
      throw err;
    }
    this.logger.debug({ path, status: res.status, accountKey }, 'Meta API success');
    return json as T;
  }

  private extractPathFromUrl(url: string): string {
    try {
      const u = new URL(url);
      return u.pathname.replace(/^\/v[\d.]+\//, '');
    } catch {
      return url;
    }
  }
}

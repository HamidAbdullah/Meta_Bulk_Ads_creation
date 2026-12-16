import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import * as https from 'https';
import { URL } from 'url';
// form-data is CJS — default import breaks at runtime ("default is not a constructor")
// form-data is CommonJS; its default import is not constructable at runtime.
// eslint-disable-next-line @typescript-eslint/no-require-imports
import FormData = require('form-data');
import {
  withExponentialRetry,
  isMetaRateLimitError,
  isNetworkError,
  META_RATE_LIMIT_BACKOFF_MS,
} from '../../common/utils/retry.util';
import { isMockMeta } from '../../config/local.config';
import { MetaRateLimitManager } from './meta-rate-limit-manager.service';
import { CTA_OPTIONS, formatCtaLabel } from '@bulk-ads/shared';
import {
  assertFacebookOnlyHasNoInstagramPublishers,
  buildPlacementCreativePayload,
  resolveCreativePlacementMode,
  summarizePlacementPayload,
  validatePlacementCreativePayload,
  type PlacementCreativeInput,
} from './meta-creative.builder';
import {
  MetaGraphApiException,
  MetaTransportException,
  type MetaGraphErrorBody,
} from './meta-api.exception';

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

export interface MetaVideoUploadResult {
  id: string;
}

export interface MetaCreativeResult {
  id: string;
}

export interface MetaAdResult {
  id: string;
}

export interface MetaInsightsRow {
  date_start?: string;
  date_stop?: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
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
  actions?: Array<{ action_type?: string; value?: string }>;
  action_values?: Array<{ action_type?: string; value?: string }>;
}

export interface MetaPageInsightMetric {
  name: string;
  title?: string;
  period?: string;
  values: Array<{ value?: number; end_time?: string }>;
}

/** Marketing API + Page Insights field sets used by the dashboard */
export const META_AD_INSIGHTS_FIELDS =
  'impressions,clicks,spend,reach,frequency,cpc,cpm,ctr,inline_link_clicks,cost_per_inline_link_click,actions,action_values,date_start,date_stop';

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
  private readonly requestTimeoutMs: number;
  private readonly videoUploadTimeoutMs: number;

  constructor(
    private config: ConfigService,
    private rateLimitManager: MetaRateLimitManager,
  ) {
    this.apiVersion = config.get('META_API_VERSION', 'v21.0');
    this.baseUrl = `https://graph.facebook.com/${this.apiVersion}`;
    this.maxRetries = parseInt(config.get('META_MAX_RETRIES', '5'), 10);
    this.requestTimeoutMs = parseInt(config.get('META_REQUEST_TIMEOUT_MS', '15000'), 10);
    this.videoUploadTimeoutMs = parseInt(
      config.get('META_VIDEO_UPLOAD_TIMEOUT_MS', '1800000'),
      10,
    );
  }

  /**
   * Fetch permissions visible to the supplied user token.
   */
  async getGrantedPermissions(
    accessToken: string,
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
    }>(accessToken, 'me/permissions');
    return (data.data ?? []).map((p) => ({
      permission: p.permission,
      status: p.status === 'granted' ? 'granted' : 'declined',
    }));
  }

  async validateAccessToken(
    accessToken: string,
  ): Promise<{ id: string; name?: string }> {
    if (isMockMeta()) {
      return { id: 'mock-user', name: 'Mock User' };
    }
    const data = await this.graphGet<{ id: string; name?: string }>(
      accessToken,
      'me',
      { fields: 'id,name' },
    );
    return data;
  }

  async getUserProfile(
    accessToken: string,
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
    );
  }

  async getFacebookPages(
    accessToken: string,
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
    );
    return data.data ?? [];
  }

  async getBusinesses(
    accessToken: string,
  ): Promise<Array<{ id: string; name: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-business-id', name: 'Demo Business Manager' }];
    }
    const data = await this.graphGet<{ data: Array<{ id: string; name: string }> }>(
      accessToken,
      'me/businesses',
      { fields: 'id,name', limit: '500' },
    );
    return data.data ?? [];
  }

  async getAdAccounts(
    accessToken: string,
  ): Promise<MetaAdAccount[]> {
    if (isMockMeta()) {
      return [{ id: 'act_demo-account', name: 'Demo Ad Account (Local)', account_status: 1 }];
    }

    // Step 1: Fetch ad accounts directly accessible by the user (/me/adaccounts)
    let directAccounts: MetaAdAccount[] = [];
    try {
      directAccounts = await this.getDirectAdAccounts(accessToken);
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
    const businessAccounts: MetaAdAccount[] = [];
    try {
      const bizData = await this.graphGet<{ data: Array<{ id: string; name: string }> }>(
        accessToken,
        'me/businesses',
        { fields: 'id,name', limit: '500' },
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

  async getDirectAdAccounts(
    accessToken: string,
  ): Promise<MetaAdAccount[]> {
    if (isMockMeta()) {
      return [{ id: 'act_demo-account', name: 'Demo Ad Account (Local)', account_status: 1 }];
    }
    const data = await this.graphGet<{ data: MetaAdAccount[] }>(
      accessToken,
      'me/adaccounts',
      { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
    );
    return data.data ?? [];
  }

  /**
   * Raw paginated GET — used by the diagnostic service to call arbitrary
   * Graph API edges and get back the raw response without any filtering.
   */
  async rawGraphGet<T>(
    accessToken: string,
    path: string,
    query: Record<string, string> = {},
    metaAccountId?: string,
  ): Promise<T> {
    return this.graphGet<T>(accessToken, path, query, metaAccountId);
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
          frequency: '1.5',
          ctr: '3.05',
          cpc: '0.41',
          cpm: '12.56',
          actions: [{ action_type: 'purchase', value: '12' }],
          action_values: [{ action_type: 'purchase', value: '640.00' }],
        },
        {
          campaign_id: 'mock-campaign-2',
          campaign_name: 'Retargeting',
          impressions: '8200',
          clicks: '210',
          spend: '98.10',
          reach: '6100',
          frequency: '3.2',
          ctr: '2.56',
          cpc: '0.47',
          cpm: '11.96',
          actions: [{ action_type: 'purchase', value: '18' }],
          action_values: [{ action_type: 'purchase', value: '820.00' }],
        },
      ];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const query: Record<string, string> = {
      fields: 'campaign_id,campaign_name,impressions,clicks,spend,reach,ctr,cpc,cpm,frequency,inline_link_clicks,actions,action_values',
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
      adAccountId,
    );
    return data.data ?? [];
  }

  /** Ad-set level insights for Audience Intelligence “By audience”. */
  async getAdAccountAdSetInsights(
    accessToken: string,
    adAccountId: string,
    options: {
      datePreset?: MetaInsightsDatePreset;
      timeRange?: MetaInsightsTimeRange;
      limit?: number;
    } = {},
  ): Promise<MetaInsightsRow[]> {
    const datePreset = normalizeMetaInsightsDatePreset(options.datePreset ?? 'last_7d');
    if (isMockMeta()) {
      return [
        {
          adset_id: 'mock-adset-1',
          adset_name: 'Prospecting — Lookalike 1%',
          campaign_id: 'mock-campaign-1',
          campaign_name: 'Demo Campaign',
          impressions: '9000',
          clicks: '240',
          spend: '110.00',
          reach: '7200',
          frequency: '1.4',
          ctr: '2.67',
          cpc: '0.46',
          cpm: '12.22',
          actions: [{ action_type: 'purchase', value: '8' }],
          action_values: [{ action_type: 'purchase', value: '420.00' }],
        },
        {
          adset_id: 'mock-adset-2',
          adset_name: 'Retargeting — Cart abandoners',
          campaign_id: 'mock-campaign-2',
          campaign_name: 'Retargeting',
          impressions: '5200',
          clicks: '180',
          spend: '72.00',
          reach: '2100',
          frequency: '3.8',
          ctr: '3.46',
          cpc: '0.40',
          cpm: '13.85',
          actions: [{ action_type: 'purchase', value: '14' }],
          action_values: [{ action_type: 'purchase', value: '610.00' }],
        },
        {
          adset_id: 'mock-adset-3',
          adset_name: 'Retargeting — Site visitors 14d',
          campaign_id: 'mock-campaign-2',
          campaign_name: 'Retargeting',
          impressions: '3000',
          clicks: '90',
          spend: '40.00',
          reach: '1500',
          frequency: '4.2',
          ctr: '3.00',
          cpc: '0.44',
          cpm: '13.33',
          actions: [{ action_type: 'purchase', value: '6' }],
          action_values: [{ action_type: 'purchase', value: '250.00' }],
        },
      ];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const query: Record<string, string> = {
      fields:
        'adset_id,adset_name,campaign_id,campaign_name,impressions,clicks,spend,reach,ctr,cpc,cpm,frequency,inline_link_clicks,actions,action_values',
      level: 'adset',
      limit: String(options.limit ?? 50),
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
  ): Promise<{ id: string; username?: string } | null> {
    if (isMockMeta()) {
      return { id: 'mock-instagram-user-id', username: 'mock_ig' };
    }
    try {
      return await this.getInstagramBusinessAccountStrict(accessToken, pageId);
    } catch (err) {
      this.logger.warn(
        { pageId, err: (err as Error).message },
        'Could not fetch Instagram business account from Page',
      );
      return null;
    }
  }

  async getInstagramBusinessAccountStrict(
    accessToken: string,
    pageId: string,
  ): Promise<{ id: string; username?: string } | null> {
    if (isMockMeta()) {
      return { id: 'mock-instagram-user-id', username: 'mock_ig' };
    }
    const data = await this.graphGet<{
      instagram_business_account?: { id: string; username?: string };
    }>(
      accessToken,
      pageId,
      { fields: 'instagram_business_account{id,username}' },
    );
    return data.instagram_business_account ?? null;
  }

  async listAdAccountPromotePages(
    accessToken: string,
    adAccountId: string,
  ): Promise<Array<{ id: string; name?: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-page-id', name: 'Mock Page' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: Array<{ id: string; name?: string }> }>(
      accessToken,
      `${accountId}/promote_pages`,
      { fields: 'id,name', limit: '500' },
      adAccountId,
    );
    return data.data ?? [];
  }

  async listAdAccountInstagramAccounts(
    accessToken: string,
    adAccountId: string,
  ): Promise<Array<{ id: string; username?: string }>> {
    if (isMockMeta()) {
      return [{ id: 'mock-instagram-user-id', username: 'mock_ig' }];
    }
    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphGet<{ data: Array<{ id: string; username?: string }> }>(
      accessToken,
      `${accountId}/instagram_accounts`,
      { fields: 'id,username', limit: '500' },
      adAccountId,
    );
    return data.data ?? [];
  }

  async getNodeBusiness(
    accessToken: string,
    nodeId: string,
  ): Promise<{ id: string; name?: string } | null> {
    if (isMockMeta()) {
      return { id: 'mock-business-id', name: 'Mock Business' };
    }
    try {
      const data = await this.graphGet<{ business?: { id: string; name?: string } }>(
        accessToken,
        nodeId,
        { fields: 'business{id,name}' },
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

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/campaigns`, body, adAccountId);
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

    const data = await this.graphPost<{ id: string }>(accessToken, `${accountId}/adsets`, body, adAccountId);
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
      }, adAccountId);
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
      adAccountId,
    );

    const hashes = Object.values(response.images ?? {});
    if (!hashes[0]?.hash) throw new Error('Image upload failed: no hash returned');
    return { hash: hashes[0].hash };
  }

  /**
   * Stream a local video file to Meta Advideos (never base64 / RAM-buffer the whole file).
   */
  async uploadVideo(
    accessToken: string,
    adAccountId: string,
    localFilePath: string,
    filename: string,
  ): Promise<MetaVideoUploadResult> {
    if (isMockMeta()) {
      const hash = createHash('md5').update(filename).digest('hex').slice(0, 12);
      return { id: `mock_video_${hash}` };
    }

    const stats = await fs.stat(localFilePath);
    if (!stats.size) {
      throw new Error(`Empty video file for ${filename}`);
    }

    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;

    this.logger.log({
      msg: 'Uploading video to Meta Advideos',
      accountId,
      filename,
      bytes: stats.size,
    });

    // Rebuild FormData on each attempt — streams cannot be replayed after a retry.
    const data = await this.graphPostMultipart<{ id: string }>(
      `${accountId}/advideos`,
      () => {
        const form = new FormData();
        form.append('access_token', accessToken);
        form.append('name', filename);
        form.append('source', createReadStream(localFilePath), {
          filename,
          contentType: mimeForVideo(filename),
          knownLength: stats.size,
        });
        return form;
      },
      adAccountId,
      this.videoUploadTimeoutMs,
    );
    if (!data.id) throw new Error(`Video upload failed for ${filename}: no id returned`);
    return { id: data.id };
  }

  async createAdCreative(
    accessToken: string,
    adAccountId: string,
    params: PlacementCreativeInput & { name: string },
  ): Promise<MetaCreativeResult> {
    const payload = buildPlacementCreativePayload(params);
    const placementMode = resolveCreativePlacementMode(params);
    const validation = validatePlacementCreativePayload(
      payload.object_story_spec,
      payload.asset_feed_spec,
    );
    const placementSummary = summarizePlacementPayload(payload);

    if (placementMode === 'facebook_only') {
      assertFacebookOnlyHasNoInstagramPublishers(payload);
    }

    const requestBody: Record<string, string> = {
      name: params.name,
      object_story_spec: JSON.stringify(payload.object_story_spec),
    };
    if (payload.asset_feed_spec) {
      requestBody.asset_feed_spec = JSON.stringify(payload.asset_feed_spec);
    }
    if (payload.use_page_actor_override) {
      requestBody.use_page_actor_override = 'true';
    }

    this.logger.log({
      msg: 'Meta creative FINAL payload before API request',
      creativeName: params.name,
      placementMode,
      ad_formats: placementSummary.ad_formats,
      squareHash: placementSummary.squareHash,
      verticalHash: placementSummary.verticalHash,
      horizontalHash: placementSummary.horizontalHash,
      squareVideoId: placementSummary.squareVideoId,
      verticalVideoId: placementSummary.verticalVideoId,
      horizontalVideoId: placementSummary.horizontalVideoId,
      page_id: placementSummary.page_id,
      instagram_user_id: placementSummary.instagram_user_id,
      instagram_actor_id: placementSummary.instagram_actor_id,
      use_page_actor_override: placementSummary.use_page_actor_override,
      publisher_platforms: placementSummary.publisher_platforms,
      facebook_positions: placementSummary.facebook_positions,
      instagram_positions: placementSummary.instagram_positions,
      messenger_positions: placementSummary.messenger_positions,
      device_platforms: placementSummary.device_platforms,
      hasInstagramInPublishers: placementSummary.hasInstagramInPublishers,
      hasMessengerInPublishers: placementSummary.hasMessengerInPublishers,
      object_story_spec: payload.object_story_spec,
      asset_feed_spec: payload.asset_feed_spec,
      requestBodyKeys: Object.keys(requestBody),
      childAttachmentsCount: validation.childAttachmentsCount,
      interactiveComponentsSpecCount: validation.interactiveComponentsSpecCount,
    });

    if (isMockMeta()) {
      return { id: `mock_creative_${Date.now()}` };
    }

    const accountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const data = await this.graphPost<{ id: string }>(
      accessToken,
      `${accountId}/adcreatives`,
      requestBody,
      adAccountId,
    );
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
    }, adAccountId);
    return { id: data.id };
  }

  private appendGraphAuthParams(
    params: URLSearchParams,
    accessToken: string,
  ): void {
    params.set('access_token', accessToken);
  }

  private async graphGet<T>(
    accessToken: string,
    path: string,
    query: Record<string, string> = {},
    metaAccountId?: string,
  ): Promise<T> {
    const params = new URLSearchParams(query);
    this.appendGraphAuthParams(params, accessToken);
    const url = `${this.baseUrl}/${path}?${params}`;
    return this.request<T>(url, { path, metaAccountId });
  }

  private async graphPost<T>(
    accessToken: string,
    path: string,
    body: Record<string, string>,
    metaAccountId?: string,
  ): Promise<T> {
    const params = new URLSearchParams(body);
    this.appendGraphAuthParams(params, accessToken);
    const url = `${this.baseUrl}/${path}`;
    return this.request<T>(url, { method: 'POST', path, metaAccountId, isPost: true, postBody: params.toString() });
  }

  private async graphPostMultipart<T>(
    path: string,
    buildForm: () => FormData,
    metaAccountId?: string,
    timeoutMs?: number,
  ): Promise<T> {
    const url = `${this.baseUrl}/${path}`;
    const accountKey = this.rateLimitManager.resolveAccountKey(path, metaAccountId);
    const limiter = this.rateLimitManager.forAccount(accountKey);
    const timeout = timeoutMs ?? this.videoUploadTimeoutMs;

    return limiter.schedule(
      () =>
        this.executeWithRetry<T>(
          async () => {
            const form = buildForm();
            try {
              const headers = form.getHeaders() as Record<string, string>;
              const contentLength = await new Promise<number>((resolve, reject) => {
                form.getLength((err, length) => (err ? reject(err) : resolve(length)));
              });
              headers['Content-Length'] = String(contentLength);

              // Use https + form.pipe — Node fetch + form-data streams fails with
              // opaque "Could not reach Meta Graph API" (duplex / BodyInit mismatch).
              const res = await this.postMultipartViaHttps(url, form, headers, timeout);
              return await this.parseGraphResponse<T>(res, path, accountKey);
            } catch (err) {
              if (err instanceof MetaGraphApiException) throw err;
              this.logger.warn(
                {
                  path,
                  err: String((err as Error)?.message ?? err).slice(0, 300),
                  cause: String((err as { cause?: unknown })?.cause ?? '').slice(0, 300),
                },
                'Meta multipart upload transport failure',
              );
              throw new MetaTransportException(err, path);
            }
          },
          path,
          limiter,
        ),
      { path },
    );
  }

  /**
   * Stream multipart FormData to Graph via Node https (not fetch).
   * Keeps video off the heap — pipes file stream straight to Meta.
   */
  private postMultipartViaHttps(
    url: string,
    form: FormData,
    headers: Record<string, string>,
    timeoutMs: number,
  ): Promise<Response> {
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      const req = https.request(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: parsed.port || 443,
          path: `${parsed.pathname}${parsed.search}`,
          method: 'POST',
          headers,
        },
        (incoming) => {
          const chunks: Buffer[] = [];
          incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
          incoming.on('end', () => {
            const body = Buffer.concat(chunks).toString('utf8');
            const outHeaders = new Headers();
            for (const [key, value] of Object.entries(incoming.headers)) {
              if (value == null) continue;
              if (Array.isArray(value)) {
                for (const item of value) outHeaders.append(key, item);
              } else {
                outHeaders.set(key, value);
              }
            }
            resolve(
              new Response(body, {
                status: incoming.statusCode ?? 500,
                statusText: incoming.statusMessage ?? '',
                headers: outHeaders,
              }),
            );
          });
          incoming.on('error', reject);
        },
      );

      req.setTimeout(timeoutMs, () => {
        req.destroy(Object.assign(new Error('Meta Graph API request timed out.'), { code: 'ETIMEDOUT' }));
      });
      req.on('error', reject);
      form.on('error', (err) => {
        req.destroy(err);
        reject(err);
      });
      form.pipe(req);
    });
  }

  private async request<T>(
    url: string,
    meta?: {
      method?: string;
      path?: string;
      metaAccountId?: string;
      isPost?: boolean;
      postBody?: string;
      timeoutMs?: number;
    },
  ): Promise<T> {
    const path = meta?.path ?? this.extractPathFromUrl(url);
    const accountKey = this.rateLimitManager.resolveAccountKey(path, meta?.metaAccountId);
    const limiter = this.rateLimitManager.forAccount(accountKey);

    return limiter.schedule(
      () =>
        this.executeWithRetry<T>(
          async () => {
            const controller = new AbortController();
            const timeout = setTimeout(
              () => controller.abort(),
              meta?.timeoutMs ?? this.requestTimeoutMs,
            );
            try {
              const res = await fetch(url, {
                method: meta?.method ?? 'GET',
                signal: controller.signal,
                ...(meta?.isPost
                  ? {
                      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                      body: meta.postBody,
                    }
                  : {}),
              });
              return await this.parseGraphResponse<T>(res, path, accountKey);
            } catch (err) {
              if (err instanceof MetaGraphApiException) throw err;
              throw new MetaTransportException(err, path);
            } finally {
              clearTimeout(timeout);
            }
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
      delayFor: (attempt, error) =>
        isNetworkError(error) && !isMetaRateLimitError(error)
          ? Math.min(500 * Math.pow(2, attempt - 1), 5000)
          : undefined,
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
    const text = await res.text();
    const json = this.parseGraphJson(text, res.ok);
    if (!res.ok) {
      throw new MetaGraphApiException(res.status, this.extractGraphError(json, res.statusText), path);
    }
    this.logger.debug({ path, status: res.status, accountKey }, 'Meta API success');
    return json as T;
  }

  private parseGraphJson(text: string, ok: boolean): unknown {
    if (!text.trim()) return {};
    try {
      return JSON.parse(text) as unknown;
    } catch (err) {
      if (!ok) {
        return { error: { message: text, type: 'InvalidGraphResponse' } };
      }
      throw err;
    }
  }

  private extractGraphError(json: unknown, fallbackMessage: string): MetaGraphErrorBody {
    if (typeof json === 'object' && json !== null) {
      const maybeError = (json as { error?: unknown }).error;
      if (typeof maybeError === 'object' && maybeError !== null) {
        return maybeError as MetaGraphErrorBody;
      }
    }
    return {
      message: fallbackMessage || 'Meta API request failed.',
      type: 'MetaApiError',
    };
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

function mimeForVideo(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'video/mp4';
}

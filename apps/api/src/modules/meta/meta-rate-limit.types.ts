export type MetaRateLimitMode = 'normal' | 'slow' | 'paused' | 'stopped';

export interface MetaUsageSnapshot {
  appUsagePercent: number;
  adAccountUsagePercent: number;
  businessUseCaseUsagePercent: number;
  updatedAt: string;
}

export interface MetaRateLimitMetrics {
  metaAccountId: string;
  mode: MetaRateLimitMode;
  queueDepth: number;
  activeRequests: number;
  requestsLastMinute: number;
  totalRequests: number;
  totalRetries: number;
  pauseCount: number;
  lastPauseAt: string | null;
  lastResumeAt: string | null;
  usage: MetaUsageSnapshot;
  config: {
    maxConcurrent: number;
    minIntervalMs: number;
    warningThreshold: number;
    criticalThreshold: number;
    pauseThreshold: number;
    stopThreshold: number;
  };
}

/** Summary row for GET /meta/rate-limit/accounts */
export interface MetaAccountRateLimitSummary {
  accountId: string;
  accountName?: string;
  mode: MetaRateLimitMode;
  usage: number;
  queueDepth: number;
  activeRequests: number;
  totalRetries: number;
  canAcceptNewJobs: boolean;
  usageDetail: MetaUsageSnapshot;
}

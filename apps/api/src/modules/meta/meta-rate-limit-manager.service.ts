import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaAccountRateLimiter, type MetaAccountRateLimiterConfig } from './meta-account-rate-limiter';
import type { MetaAccountRateLimitSummary, MetaRateLimitMetrics } from './meta-rate-limit.types';
import {
  META_PLATFORM_RATE_LIMIT_KEY,
  extractMetaAccountIdFromPath,
  formatMetaAdAccountId,
  normalizeMetaAdAccountId,
} from './meta-account-id.util';

@Injectable()
export class MetaRateLimitManager {
  private readonly logger = new Logger(MetaRateLimitManager.name);
  private readonly limiters = new Map<string, MetaAccountRateLimiter>();
  private readonly config: MetaAccountRateLimiterConfig;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    this.config = {
      maxConcurrent: parseInt(configService.get('META_MAX_CONCURRENT_REQUESTS', '2'), 10),
      minIntervalMs: parseInt(configService.get('META_MIN_REQUEST_INTERVAL_MS', '1000'), 10),
      warningThreshold: parseInt(configService.get('META_USAGE_WARNING_THRESHOLD', '70'), 10),
      criticalThreshold: parseInt(configService.get('META_USAGE_CRITICAL_THRESHOLD', '85'), 10),
      pauseThreshold: parseInt(configService.get('META_USAGE_PAUSE_THRESHOLD', '95'), 10),
      stopThreshold: parseInt(configService.get('META_USAGE_STOP_THRESHOLD', '99'), 10),
    };
  }

  /** Resolve limiter key from explicit account id or Graph path. */
  resolveAccountKey(path: string, explicitMetaAccountId?: string): string {
    if (explicitMetaAccountId) {
      return normalizeMetaAdAccountId(explicitMetaAccountId);
    }
    const fromPath = extractMetaAccountIdFromPath(path);
    return fromPath ?? META_PLATFORM_RATE_LIMIT_KEY;
  }

  forAccount(metaAccountId: string): MetaAccountRateLimiter {
    const key = normalizeMetaAdAccountId(metaAccountId) || metaAccountId;
    let limiter = this.limiters.get(key);
    if (!limiter) {
      limiter = new MetaAccountRateLimiter(key, this.config);
      this.limiters.set(key, limiter);
      this.logger.debug({ metaAccountId: formatMetaAdAccountId(key) }, 'Created ad-account rate limiter');
    }
    limiter.touch();
    return limiter;
  }

  forPath(path: string, explicitMetaAccountId?: string): MetaAccountRateLimiter {
    return this.forAccount(this.resolveAccountKey(path, explicitMetaAccountId));
  }

  canAcceptNewJobs(metaAccountId: string): boolean {
    return this.forAccount(metaAccountId).canAcceptNewJobs();
  }

  getMetrics(metaAccountId: string): MetaRateLimitMetrics {
    return this.forAccount(metaAccountId).getMetrics();
  }

  /** All in-memory limiters (active sessions). */
  listActiveLimiters(): MetaRateLimitMetrics[] {
    return Array.from(this.limiters.values()).map((l) => l.getMetrics());
  }

  /** Org-scoped account limiter summaries for monitoring. */
  async listOrganizationAccountSummaries(organizationId: string): Promise<MetaAccountRateLimitSummary[]> {
    const accounts = await this.prisma.metaAccount.findMany({
      where: { organizationId, isActive: true },
      select: { metaAccountId: true, accountName: true },
      orderBy: { accountName: 'asc' },
    });

    return accounts.map((row) => {
      const metrics = this.forAccount(row.metaAccountId).getMetrics();
      return this.toSummary(metrics, row.accountName ?? undefined);
    });
  }

  /** Org-scoped account limiter summaries for monitoring (GET /meta/rate-limit/accounts). */
  async listAccountMonitoring(organizationId: string): Promise<MetaAccountRateLimitSummary[]> {
    const fromDb = await this.listOrganizationAccountSummaries(organizationId);
    const known = new Set(fromDb.map((r) => normalizeMetaAdAccountId(r.accountId)));

    for (const limiter of this.limiters.values()) {
      if (limiter.metaAccountId === META_PLATFORM_RATE_LIMIT_KEY) continue;
      if (known.has(limiter.metaAccountId)) continue;
      fromDb.push(this.toSummary(limiter.getMetrics()));
    }

    return fromDb;
  }

  private toSummary(metrics: MetaRateLimitMetrics, accountName?: string): MetaAccountRateLimitSummary {
    return {
      accountId: metrics.metaAccountId,
      accountName,
      mode: metrics.mode,
      usage: metrics.usage.adAccountUsagePercent,
      queueDepth: metrics.queueDepth,
      activeRequests: metrics.activeRequests,
      totalRetries: metrics.totalRetries,
      canAcceptNewJobs: metrics.mode !== 'stopped',
      usageDetail: metrics.usage,
    };
  }
}

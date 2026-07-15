import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { MetaRateLimitMetrics, MetaRateLimitMode, MetaUsageSnapshot } from './meta-rate-limit.types';
import { formatMetaAdAccountId, normalizeMetaAdAccountId } from './meta-account-id.util';

interface QueuedCall<T> {
  fn: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
  path?: string;
}

export interface MetaAccountRateLimiterConfig {
  maxConcurrent: number;
  minIntervalMs: number;
  warningThreshold: number;
  criticalThreshold: number;
  pauseThreshold: number;
  stopThreshold: number;
}

/**
 * Independent rate limiter for one Meta ad account (or the platform bucket).
 * Mode is driven by ad-account usage only — one account cannot pause another.
 */
export class MetaAccountRateLimiter {
  private readonly logger: Logger;
  private readonly config: MetaAccountRateLimiterConfig;
  readonly metaAccountId: string;

  private queue: QueuedCall<unknown>[] = [];
  private active = 0;
  private lastRequestAt = 0;
  private mode: MetaRateLimitMode = 'normal';
  private pausedUntil = 0;

  private totalRequests = 0;
  private totalRetries = 0;
  private pauseCount = 0;
  private lastPauseAt: Date | null = null;
  private lastResumeAt: Date | null = null;
  private requestTimestamps: number[] = [];
  private lastActivityAt = Date.now();

  private usage: MetaUsageSnapshot = {
    appUsagePercent: 0,
    adAccountUsagePercent: 0,
    businessUseCaseUsagePercent: 0,
    updatedAt: new Date(0).toISOString(),
  };

  constructor(metaAccountId: string, config: MetaAccountRateLimiterConfig) {
    this.metaAccountId = normalizeMetaAdAccountId(metaAccountId) || metaAccountId;
    this.config = config;
    this.logger = new Logger(`MetaAccountRateLimiter:${formatMetaAdAccountId(this.metaAccountId)}`);
  }

  touch(): void {
    this.lastActivityAt = Date.now();
  }

  getLastActivityAt(): number {
    return this.lastActivityAt;
  }

  canAcceptNewJobs(): boolean {
    return this.mode !== 'stopped';
  }

  recordRetry(): void {
    this.totalRetries += 1;
    this.touch();
  }

  async schedule<T>(fn: () => Promise<T>, meta?: { path?: string }): Promise<T> {
    this.touch();
    if (this.mode === 'stopped') {
      throw new ServiceUnavailableException(
        `Meta ad account ${formatMetaAdAccountId(this.metaAccountId)} is at critical usage. Requests are blocked until usage drops.`,
      );
    }

    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        fn: fn as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
        path: meta?.path,
      });
      void this.drain();
    });
  }

  recordResponseHeaders(headers: Headers): void {
    this.touch();
    this.updateUsageFromHeader(headers.get('x-app-usage'), 'app');
    this.updateAdAccountUsageFromHeader(headers.get('x-ad-account-usage'));
    this.updateUsageFromHeader(headers.get('x-business-use-case-usage'), 'business');
    this.recomputeMode();
  }

  getMetrics(): MetaRateLimitMetrics {
    const now = Date.now();
    this.requestTimestamps = this.requestTimestamps.filter((t) => now - t < 60_000);
    return {
      metaAccountId: formatMetaAdAccountId(this.metaAccountId),
      mode: this.mode,
      queueDepth: this.queue.length,
      activeRequests: this.active,
      requestsLastMinute: this.requestTimestamps.length,
      totalRequests: this.totalRequests,
      totalRetries: this.totalRetries,
      pauseCount: this.pauseCount,
      lastPauseAt: this.lastPauseAt?.toISOString() ?? null,
      lastResumeAt: this.lastResumeAt?.toISOString() ?? null,
      usage: { ...this.usage },
      config: { ...this.config },
    };
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0 && this.active < this.effectiveMaxConcurrent()) {
      if (this.mode === 'paused' || this.mode === 'stopped') {
        if (Date.now() < this.pausedUntil) {
          await this.sleep(Math.min(this.pausedUntil - Date.now(), 5000));
          this.recomputeMode();
          continue;
        }
        this.recomputeMode();
        if (this.mode === 'paused' || this.mode === 'stopped') continue;
      }

      const item = this.queue.shift();
      if (!item) break;

      const interval = this.effectiveMinInterval();
      const elapsed = Date.now() - this.lastRequestAt;
      if (elapsed < interval) {
        await this.sleep(interval - elapsed);
      }

      this.active += 1;
      this.lastRequestAt = Date.now();
      this.totalRequests += 1;
      this.requestTimestamps.push(Date.now());

      void this.runItem(item);
    }
  }

  private async runItem(item: QueuedCall<unknown>): Promise<void> {
    const startedAt = Date.now();
    try {
      const result = await item.fn();
      item.resolve(result);
    } catch (err) {
      item.reject(err);
    } finally {
      this.active -= 1;
      this.logger.debug(
        {
          path: item.path,
          durationMs: Date.now() - startedAt,
          mode: this.mode,
          queue: this.queue.length,
        },
        'Meta account rate limiter request complete',
      );
      void this.drain();
    }
  }

  private effectiveMaxConcurrent(): number {
    if (this.mode === 'slow') return Math.max(1, Math.floor(this.config.maxConcurrent / 2));
    if (this.mode === 'paused' || this.mode === 'stopped') return 0;
    return this.config.maxConcurrent;
  }

  private effectiveMinInterval(): number {
    if (this.mode === 'slow') return this.config.minIntervalMs * 2;
    if (this.mode === 'paused') return this.config.minIntervalMs * 4;
    return this.config.minIntervalMs;
  }

  /** Per-account mode uses ad-account usage only (not shared app bucket). */
  private peakUsagePercent(): number {
    return this.usage.adAccountUsagePercent;
  }

  private recomputeMode(): void {
    const peak = this.peakUsagePercent();
    const prev = this.mode;
    const { stopThreshold, pauseThreshold, criticalThreshold, warningThreshold } = this.config;

    if (peak >= stopThreshold) {
      this.mode = 'stopped';
      this.pausedUntil = Date.now() + 60_000;
    } else if (peak >= pauseThreshold) {
      this.mode = 'paused';
      this.pausedUntil = Date.now() + 30_000;
    } else if (peak >= criticalThreshold) {
      this.mode = 'slow';
    } else if (peak >= warningThreshold) {
      this.mode = 'slow';
    } else {
      this.mode = 'normal';
      this.pausedUntil = 0;
    }

    if (prev !== this.mode) {
      if (this.mode === 'paused' || this.mode === 'stopped') {
        this.pauseCount += 1;
        this.lastPauseAt = new Date();
        this.logger.warn(
          { mode: this.mode, peakUsage: peak, usage: this.usage },
          'Meta account rate limiter throttling',
        );
      } else if (prev === 'paused' || prev === 'stopped') {
        this.lastResumeAt = new Date();
        this.logger.log({ mode: this.mode, peakUsage: peak }, 'Meta account rate limiter resumed');
        void this.drain();
      } else {
        this.logger.log({ mode: this.mode, peakUsage: peak }, 'Meta account rate limiter adjusted');
      }
    }
  }

  private updateAdAccountUsageFromHeader(raw: string | null): void {
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, { call_count?: number }>;
      const entry = parsed[this.metaAccountId];
      if (entry && typeof entry.call_count === 'number') {
        this.usage.adAccountUsagePercent = entry.call_count;
        this.usage.updatedAt = new Date().toISOString();
        return;
      }
      let max = 0;
      for (const val of Object.values(parsed)) {
        if (val && typeof val.call_count === 'number') {
          max = Math.max(max, val.call_count);
        }
      }
      if (max > 0) {
        this.usage.adAccountUsagePercent = max;
        this.usage.updatedAt = new Date().toISOString();
      }
    } catch {
      /* ignore malformed headers */
    }
  }

  private updateUsageFromHeader(
    raw: string | null,
    kind: 'app' | 'business',
  ): void {
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, { call_count?: number }> | { call_count?: number };
      let callCount = 0;
      if (typeof (parsed as { call_count?: number }).call_count === 'number') {
        callCount = (parsed as { call_count: number }).call_count;
      } else {
        for (const val of Object.values(parsed)) {
          if (val && typeof val.call_count === 'number') {
            callCount = Math.max(callCount, val.call_count);
          }
        }
      }
      if (kind === 'app') this.usage.appUsagePercent = callCount;
      if (kind === 'business') this.usage.businessUseCaseUsagePercent = callCount;
      this.usage.updatedAt = new Date().toISOString();
    } catch {
      /* ignore malformed headers */
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }
}

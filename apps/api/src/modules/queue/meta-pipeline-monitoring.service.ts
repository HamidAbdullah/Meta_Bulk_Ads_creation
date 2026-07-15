import { Injectable, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { isSyncQueue } from '../../config/local.config';
import { metaQueueConfig } from '../../config/meta-queue.config';
import { MetaRateLimitManager } from '../meta/meta-rate-limit-manager.service';
import { MetaImageCacheService } from '../meta/meta-image-cache.service';
import type { MetaAccountRateLimitSummary, MetaRateLimitMetrics } from '../meta/meta-rate-limit.types';

interface QueueCounts {
  waiting: number;
  active: number;
  failed: number;
  delayed: number;
}

export interface MetaPipelineMonitoringSnapshot {
  timestamp: string;
  metaAccountId?: string;
  canAcceptNewJobs: boolean;
  rateLimit: MetaRateLimitMetrics | MetaRateLimitMetrics[];
  accounts?: MetaAccountRateLimitSummary[];
  queues:
    | { mode: 'sync'; parallelism: number }
    | {
        mode: 'bull';
        assetUpload: QueueCounts;
        creative: QueueCounts;
        adCreation: QueueCounts;
        retry: QueueCounts;
      };
  workerConcurrency: typeof metaQueueConfig;
  imageCache: { entries: number };
}

@Injectable()
export class MetaPipelineMonitoringService {
  constructor(
    private rateLimitManager: MetaRateLimitManager,
    private imageCache: MetaImageCacheService,
    @Optional() @InjectQueue(QUEUE_NAMES.ASSET_UPLOAD) private assetQueue?: Queue,
    @Optional() @InjectQueue(QUEUE_NAMES.CREATIVE) private creativeQueue?: Queue,
    @Optional() @InjectQueue(QUEUE_NAMES.AD_CREATION) private adQueue?: Queue,
    @Optional() @InjectQueue(QUEUE_NAMES.RETRY) private retryQueue?: Queue,
  ) {}

  async getSnapshot(organizationId?: string, metaAccountId?: string): Promise<MetaPipelineMonitoringSnapshot> {
    const accounts = organizationId
      ? await this.rateLimitManager.listAccountMonitoring(organizationId)
      : undefined;

    const rateLimit = metaAccountId
      ? this.rateLimitManager.getMetrics(metaAccountId)
      : this.rateLimitManager.listActiveLimiters();

    const canAcceptNewJobs = metaAccountId
      ? this.rateLimitManager.canAcceptNewJobs(metaAccountId)
      : (accounts ?? []).every((a) => a.canAcceptNewJobs);

    const imageCache = await this.imageCache.stats(organizationId);
    const queues = isSyncQueue()
      ? { mode: 'sync' as const, parallelism: metaQueueConfig.syncParallel }
      : {
          mode: 'bull' as const,
          assetUpload: await this.counts(this.assetQueue),
          creative: await this.counts(this.creativeQueue),
          adCreation: await this.counts(this.adQueue),
          retry: await this.counts(this.retryQueue),
        };

    return {
      timestamp: new Date().toISOString(),
      metaAccountId: metaAccountId ? rateLimit && !Array.isArray(rateLimit) ? rateLimit.metaAccountId : metaAccountId : undefined,
      canAcceptNewJobs,
      rateLimit,
      accounts,
      queues,
      workerConcurrency: metaQueueConfig,
      imageCache,
    };
  }

  private async counts(queue?: Queue): Promise<QueueCounts> {
    if (!queue) {
      return { waiting: 0, active: 0, failed: 0, delayed: 0 };
    }
    const [waiting, active, failed, delayed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getFailedCount(),
      queue.getDelayedCount(),
    ]);
    return { waiting, active, failed, delayed };
  }
}

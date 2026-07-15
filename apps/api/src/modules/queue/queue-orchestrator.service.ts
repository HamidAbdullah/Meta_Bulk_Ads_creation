import { Inject, Injectable, Optional } from '@nestjs/common';
import { BullQueueOrchestratorService } from './bull-queue-orchestrator.service';
import { SyncQueueOrchestratorService } from './sync-queue-orchestrator.service';
import { isSyncQueue } from '../../config/local.config';

@Injectable()
export class QueueOrchestratorService {
  constructor(
    private sync: SyncQueueOrchestratorService,
    @Optional()
    @Inject(BullQueueOrchestratorService)
    private bull: BullQueueOrchestratorService | null,
  ) {}

  private get impl() {
    if (isSyncQueue()) return this.sync;
    if (!this.bull) {
      throw new Error('Bull queue not configured. Set SYNC_QUEUE=true for local mode or start Redis.');
    }
    return this.bull;
  }

  startJob(jobId: string) {
    return this.impl.startJob(jobId);
  }

  cancelJob(jobId: string) {
    return this.impl.cancelJob(jobId);
  }

  retryFailed(jobId: string) {
    return this.impl.retryFailed(jobId);
  }
}

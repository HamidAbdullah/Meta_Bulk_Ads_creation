import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { isSyncQueue } from '../../config/local.config';
import { QueueOrchestratorService } from './queue-orchestrator.service';
import { BullQueueOrchestratorService } from './bull-queue-orchestrator.service';
import { SyncQueueOrchestratorService } from './sync-queue-orchestrator.service';
import { JobPipelineService } from './job-pipeline.service';
import { JobCompletionService } from './job-completion.service';
import { AssetUploadProcessor } from './processors/asset-upload.processor';
import { CreativeProcessor } from './processors/creative.processor';
import { AdCreationProcessor } from './processors/ad-creation.processor';
import { DeadLetterProcessor } from './processors/dead-letter.processor';
import { RetryProcessor } from './processors/retry.processor';
import { MetaPipelineMonitoringService } from './meta-pipeline-monitoring.service';
import { MetaModule } from '../meta/meta.module';
import { JobsModule } from '../jobs/jobs.module';
import { StorageModule } from '../storage/storage.module';
import { WebsocketModule } from '../websocket/websocket.module';
import { BillingModule } from '../billing/billing.module';

const bullQueueRegisters = Object.values(QUEUE_NAMES).map((name) =>
  BullModule.registerQueue({ name }),
);

const bullProviders = [
  BullQueueOrchestratorService,
  AssetUploadProcessor,
  CreativeProcessor,
  AdCreationProcessor,
  DeadLetterProcessor,
  RetryProcessor,
];

@Module({
  imports: [
    ...(isSyncQueue() ? [] : bullQueueRegisters),
    MetaModule,
    StorageModule,
    BillingModule,
    forwardRef(() => JobsModule),
    forwardRef(() => WebsocketModule),
  ],
  providers: [
    QueueOrchestratorService,
    SyncQueueOrchestratorService,
    JobPipelineService,
    JobCompletionService,
    MetaPipelineMonitoringService,
    ...(isSyncQueue() ? [] : bullProviders),
  ],
  exports: [QueueOrchestratorService, JobCompletionService, MetaPipelineMonitoringService],
})
export class QueueModule {}

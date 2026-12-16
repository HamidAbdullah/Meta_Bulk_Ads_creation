import { Module, forwardRef } from '@nestjs/common';
import { JobsService } from './jobs.service';
import { JobsController } from './jobs.controller';
import { QueueModule } from '../queue/queue.module';
import { WebsocketModule } from '../websocket/websocket.module';
import { MetaModule } from '../meta/meta.module';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [
    forwardRef(() => QueueModule),
    forwardRef(() => WebsocketModule),
    MetaModule,
    BillingModule,
  ],
  controllers: [JobsController],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}

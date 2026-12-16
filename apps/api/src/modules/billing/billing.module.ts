import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PolarService } from './polar.service';
import { CreditsService } from './credits.service';
import { FeatureGuard } from '../../common/guards/feature.guard';

@Module({
  controllers: [BillingController],
  providers: [BillingService, PolarService, CreditsService, FeatureGuard],
  exports: [BillingService, PolarService, CreditsService, FeatureGuard],
})
export class BillingModule {}

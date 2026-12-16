import { Module } from '@nestjs/common';
import { AdpilotController } from './adpilot.controller';
import { AdpilotAudiencesService } from './adpilot-audiences.service';
import { AdpilotHomeService } from './adpilot-home.service';
import { AdpilotRecommendationsService } from './adpilot-recommendations.service';
import { AdpilotSettingsService } from './adpilot-settings.service';
import { AdpilotPulseService } from './adpilot-pulse.service';
import { AdpilotCreativesService } from './adpilot-creatives.service';
import { MetricsModule } from '../metrics/metrics.module';
import { AuditModule } from '../audit/audit.module';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [MetricsModule, AuditModule, BillingModule],
  controllers: [AdpilotController],
  providers: [
    AdpilotHomeService,
    AdpilotRecommendationsService,
    AdpilotSettingsService,
    AdpilotPulseService,
    AdpilotAudiencesService,
    AdpilotCreativesService,
  ],
  exports: [AdpilotHomeService, AdpilotRecommendationsService],
})
export class AdpilotModule {}

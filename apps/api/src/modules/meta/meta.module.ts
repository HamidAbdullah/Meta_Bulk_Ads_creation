import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { MetaApiService } from './meta-api.service';
import { MetaService } from './meta.service';
import { MetaObjectiveService } from './meta-objective.service';
import { MetaAssetSyncService } from './meta-asset-sync.service';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { MetaAdAccountDiagnosticService } from './meta-ad-account-diagnostic.service';
import { MetaRateLimitManager } from './meta-rate-limit-manager.service';
import { MetaImageCacheService } from './meta-image-cache.service';
import { MetaResourceReuseService } from './meta-resource-reuse.service';
import { MetaAssetValidationService } from './meta-asset-validation.service';
import { MetaController } from './meta.controller';
import { AuditModule } from '../audit/audit.module';
import { logMetaCreativeConfig } from '../../config/meta-creative.config';

@Module({
  imports: [AuditModule],
  controllers: [MetaController],
  providers: [
    MetaApiService,
    MetaService,
    MetaObjectiveService,
    MetaAssetSyncService,
    MetaAppCredentialsService,
    MetaAdAccountDiagnosticService,
    MetaRateLimitManager,
    MetaImageCacheService,
    MetaResourceReuseService,
    MetaAssetValidationService,
    {
      provide: 'META_CREATIVE_CONFIG_BOOTSTRAP',
      useFactory: (config: ConfigService) => {
        logMetaCreativeConfig(config, new Logger('MetaCreativeConfig'));
        return true;
      },
      inject: [ConfigService],
    },
  ],
  exports: [
    MetaApiService,
    MetaService,
    MetaObjectiveService,
    MetaAssetSyncService,
    MetaAppCredentialsService,
    MetaAdAccountDiagnosticService,
    MetaRateLimitManager,
    MetaImageCacheService,
    MetaResourceReuseService,
    MetaAssetValidationService,
  ],
})
export class MetaModule {}

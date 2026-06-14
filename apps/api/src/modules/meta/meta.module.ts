import { Module } from '@nestjs/common';
import { MetaApiService } from './meta-api.service';
import { MetaService } from './meta.service';
import { MetaObjectiveService } from './meta-objective.service';
import { MetaAssetSyncService } from './meta-asset-sync.service';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { MetaAdAccountDiagnosticService } from './meta-ad-account-diagnostic.service';
import { MetaController } from './meta.controller';
import { AuditModule } from '../audit/audit.module';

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
  ],
  exports: [
    MetaApiService,
    MetaService,
    MetaObjectiveService,
    MetaAssetSyncService,
    MetaAppCredentialsService,
    MetaAdAccountDiagnosticService,
  ],
})
export class MetaModule {}

import { Module } from '@nestjs/common';
import { MetaApiService } from './meta-api.service';
import { MetaService } from './meta.service';
import { MetaController } from './meta.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [MetaController],
  providers: [MetaApiService, MetaService],
  exports: [MetaApiService, MetaService],
})
export class MetaModule {}

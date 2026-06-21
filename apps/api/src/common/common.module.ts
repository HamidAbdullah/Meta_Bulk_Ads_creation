import { Global, Module } from '@nestjs/common';
import { TokenEncryptionService } from './services/token-encryption.service';
import { JobLogService } from '../modules/jobs/job-log.service';
import { PrismaModule } from '../prisma/prisma.module';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [TokenEncryptionService, JobLogService],
  exports: [TokenEncryptionService, JobLogService],
})
export class CommonModule {}

import { Module } from '@nestjs/common';
import { UploadService } from './upload.service';
import { UploadController } from './upload.controller';
import { StorageModule } from '../storage/storage.module';
import { ValidationModule } from '../validation/validation.module';
import { QueueModule } from '../queue/queue.module';

@Module({
  imports: [StorageModule, ValidationModule, QueueModule],
  controllers: [UploadController],
  providers: [UploadService],
})
export class UploadModule {}

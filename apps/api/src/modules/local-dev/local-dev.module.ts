import { Module } from '@nestjs/common';
import { LocalDevService } from './local-dev.service';

@Module({
  providers: [LocalDevService],
  exports: [LocalDevService],
})
export class LocalDevModule {}

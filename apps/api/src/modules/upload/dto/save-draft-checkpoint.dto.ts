import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';

export class SaveDraftCheckpointDto {
  @ApiProperty({ description: 'Wizard progress and completed steps' })
  @IsObject()
  checkpoint!: Record<string, unknown>;
}

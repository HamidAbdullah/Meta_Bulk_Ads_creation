import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';

export class LaunchJobDto {
  @ApiProperty({ enum: ['DRAFT', 'PUBLISH'] })
  @IsEnum(['DRAFT', 'PUBLISH'])
  publishStatus!: 'DRAFT' | 'PUBLISH';
}

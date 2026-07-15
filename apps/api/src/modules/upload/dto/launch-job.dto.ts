import { ApiProperty } from '@nestjs/swagger';
import { PublishStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class LaunchJobDto {
  @ApiProperty({ enum: PublishStatus })
  @IsEnum(PublishStatus)
  publishStatus!: PublishStatus;
}

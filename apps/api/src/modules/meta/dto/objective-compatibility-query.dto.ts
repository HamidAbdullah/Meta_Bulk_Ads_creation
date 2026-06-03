import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUrl, IsUUID, MinLength } from 'class-validator';

export class ObjectiveCompatibilityQueryDto {
  @ApiProperty()
  @IsUUID()
  campaignId!: string;

  @ApiProperty()
  @IsUUID()
  adSetId!: string;

  @ApiProperty({ example: 'LEARN_MORE' })
  @IsString()
  @MinLength(1)
  cta!: string;

  @ApiProperty({ example: 'https://example.com' })
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  destinationUrl!: string;
}

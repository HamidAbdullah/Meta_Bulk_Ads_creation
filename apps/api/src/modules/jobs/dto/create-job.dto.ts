import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, IsUrl, IsUUID, MaxLength } from 'class-validator';

export class CreateJobDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty()
  @IsUUID()
  metaAccountId!: string;

  @ApiProperty()
  @IsUUID()
  campaignId!: string;

  @ApiProperty()
  @IsUUID()
  adSetId!: string;

  @ApiProperty()
  @IsString()
  primaryText!: string;

  @ApiProperty()
  @IsString()
  headline!: string;

  @ApiProperty()
  @IsString()
  description!: string;

  @ApiProperty({ example: 'LEARN_MORE' })
  @IsString()
  cta!: string;

  @ApiProperty({ example: 'https://example.com' })
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  destinationUrl!: string;

  @ApiProperty({ enum: ['DRAFT', 'PUBLISH'] })
  @IsEnum(['DRAFT', 'PUBLISH'])
  publishStatus!: 'DRAFT' | 'PUBLISH';

  @ApiProperty({ enum: ['IMAGE', 'VIDEO'], default: 'IMAGE' })
  @IsEnum(['IMAGE', 'VIDEO'])
  mediaType!: 'IMAGE' | 'VIDEO';
}

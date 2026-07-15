import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class SelectAccountDto {
  @ApiProperty({ description: 'MetaAccount database id (from GET /meta/accounts)' })
  @IsUUID()
  metaAccountId!: string;

  @ApiPropertyOptional({ description: 'Facebook Page database id' })
  @IsOptional()
  @IsUUID()
  pageId?: string;

  @ApiPropertyOptional({ description: 'Instagram account database id' })
  @IsOptional()
  @IsUUID()
  instagramId?: string;
}

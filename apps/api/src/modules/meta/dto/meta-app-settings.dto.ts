import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class UpsertMetaAppSettingsDto {
  @ApiProperty({ example: '1474511987202085' })
  @IsString()
  @MinLength(5)
  metaAppId!: string;

  @ApiPropertyOptional({
    description: 'Leave empty to keep existing secret when updating App ID only',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  metaAppSecret?: string;
}

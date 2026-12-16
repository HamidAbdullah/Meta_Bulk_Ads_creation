import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, MinLength } from 'class-validator';

export class ConnectTokenDto {
  @ApiProperty({
    description: 'User access token from Meta Graph API Explorer or Business settings',
    example: 'EAAxxxx...',
  })
  @IsString()
  @MinLength(20)
  accessToken!: string;

  @ApiPropertyOptional({
    description: 'Optional: connect only this ad account ID (numeric, without act_ prefix)',
    example: '1234567890',
  })
  @IsOptional()
  @IsString()
  adAccountId?: string;

  @ApiPropertyOptional({
    description: 'Optional ISO-8601 expiry if known (Graph API Explorer shows this)',
    example: '2026-12-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsISO8601()
  tokenExpiresAt?: string;
}

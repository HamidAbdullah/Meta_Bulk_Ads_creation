import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class ConnectTokenDto {
  @ApiProperty({
    description: 'Long-lived User access token from Meta Graph API Explorer or Business settings',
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
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class FirebaseEmailAuthDto {
  @ApiProperty({ description: 'Firebase ID token from email/password authentication' })
  @IsString()
  @MinLength(20)
  idToken!: string;

  @ApiPropertyOptional({ description: 'Display name captured during signup' })
  @IsOptional()
  @IsString()
  fullName?: string;
}

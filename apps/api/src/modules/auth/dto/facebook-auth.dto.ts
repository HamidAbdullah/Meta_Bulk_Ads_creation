import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class FacebookAuthDto {
  @ApiProperty({ description: 'Facebook User access token from Firebase Facebook sign-in' })
  @IsString()
  @IsNotEmpty()
  @MinLength(20, { message: 'accessToken must be a valid Facebook user access token' })
  accessToken!: string;

  @ApiProperty({ description: 'Facebook user ID (must match token)' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{5,20}$/, { message: 'facebookUserId must be a numeric Facebook user ID' })
  facebookUserId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail({}, { message: 'email must be a valid email address when provided' })
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pictureUrl?: string;

  @ApiProperty({ description: 'Firebase ID token from user.getIdToken() after sign-in' })
  @IsString()
  @IsNotEmpty()
  @MinLength(20)
  firebaseIdToken!: string;

  @ApiProperty({ description: 'Firebase Auth UID (must match ID token)' })
  @IsString()
  @IsNotEmpty()
  firebaseUid!: string;
}

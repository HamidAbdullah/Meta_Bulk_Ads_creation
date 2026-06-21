import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class UpdateCampaignDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'PAUSED'] })
  @IsOptional()
  @IsEnum(['ACTIVE', 'PAUSED'])
  status?: 'ACTIVE' | 'PAUSED';

  @ApiPropertyOptional({ description: 'Daily budget in account currency (CBO only)' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  dailyBudget?: number;
}

export class UpdateAdSetDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'PAUSED'] })
  @IsOptional()
  @IsEnum(['ACTIVE', 'PAUSED'])
  status?: 'ACTIVE' | 'PAUSED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  budgetAmount?: number;

  @ApiPropertyOptional({ enum: ['DAILY', 'LIFETIME'] })
  @IsOptional()
  @IsEnum(['DAILY', 'LIFETIME'])
  budgetType?: 'DAILY' | 'LIFETIME';
}

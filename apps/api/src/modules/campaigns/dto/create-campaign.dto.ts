import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCampaignDto {
  @ApiProperty()
  @IsUUID()
  metaAccountId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ enum: ['AWARENESS', 'TRAFFIC', 'ENGAGEMENT', 'LEADS', 'SALES'] })
  @IsEnum(['AWARENESS', 'TRAFFIC', 'ENGAGEMENT', 'LEADS', 'SALES'])
  objective!: 'AWARENESS' | 'TRAFFIC' | 'ENGAGEMENT' | 'LEADS' | 'SALES';

  @ApiProperty({ enum: ['CBO', 'ABO'], default: 'ABO' })
  @IsEnum(['CBO', 'ABO'])
  budgetStrategy!: 'CBO' | 'ABO';

  @ApiProperty({ enum: ['NONE', 'HOUSING', 'EMPLOYMENT', 'CREDIT'] })
  @IsEnum(['NONE', 'HOUSING', 'EMPLOYMENT', 'CREDIT'])
  specialAdCategory!: 'NONE' | 'HOUSING' | 'EMPLOYMENT' | 'CREDIT';

  @ApiProperty({ enum: ['PAUSED', 'ACTIVE'] })
  @IsEnum(['PAUSED', 'ACTIVE'])
  status!: 'PAUSED' | 'ACTIVE';

  @ApiPropertyOptional({
    description:
      'Meta is_adset_budget_sharing_enabled. Required for ABO; ignored when CBO uses campaign budget.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isAdsetBudgetSharingEnabled?: boolean;

  @ApiPropertyOptional({
    description: 'Campaign daily budget (account currency). Used when budgetStrategy is CBO.',
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  campaignDailyBudget?: number;
}

export class CreateAdSetDto {
  @ApiProperty()
  @IsUUID()
  campaignId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ enum: ['DAILY', 'LIFETIME'] })
  @IsEnum(['DAILY', 'LIFETIME'])
  budgetType!: 'DAILY' | 'LIFETIME';

  @ApiProperty({ description: 'Budget amount in account currency units' })
  @IsNumber()
  @Min(1)
  budgetAmount!: number;

  @ApiProperty({ enum: ['WEBSITE', 'APP', 'MESSENGER', 'CALLS', 'WEBSITE_AND_CALLS'] })
  @IsEnum(['WEBSITE', 'APP', 'MESSENGER', 'CALLS', 'WEBSITE_AND_CALLS'])
  conversionLocation!: 'WEBSITE' | 'APP' | 'MESSENGER' | 'CALLS' | 'WEBSITE_AND_CALLS';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pixelId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conversionEvent?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  builderConfig?: Record<string, unknown>;
}

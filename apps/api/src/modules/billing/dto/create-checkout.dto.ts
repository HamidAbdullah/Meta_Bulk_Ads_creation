import { IsIn } from 'class-validator';
import type { PaidBillingPlanId } from '@bulk-ads/shared';

export class CreateCheckoutDto {
  @IsIn(['starter', 'pro', 'agency'])
  planId!: PaidBillingPlanId;
}

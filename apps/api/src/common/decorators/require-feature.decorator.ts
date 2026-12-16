import { SetMetadata } from '@nestjs/common';
import type { PlanFeature } from '@bulk-ads/shared';

export const REQUIRED_FEATURE_KEY = 'requiredFeature';
export const RequireFeature = (feature: PlanFeature) => SetMetadata(REQUIRED_FEATURE_KEY, feature);

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlanFeature } from '@bulk-ads/shared';
import { REQUIRED_FEATURE_KEY } from '../decorators/require-feature.decorator';
import { CreditsService } from '../../modules/billing/credits.service';
import type { AuthUser } from '../decorators/current-user.decorator';

@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private credits: CreditsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<PlanFeature | undefined>(REQUIRED_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!feature) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const orgId = request.user?.orgId;
    if (!orgId) return false;

    await this.credits.assertFeature(orgId, feature);
    return true;
  }
}

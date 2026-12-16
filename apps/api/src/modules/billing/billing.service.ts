import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import {
  BILLING_PLANS,
  PLAN_ENTITLEMENTS,
  type BillingPlanId,
  type BillingPlanSummary,
  type OrganizationSubscriptionSummary,
  type PaidBillingPlanId,
} from '@bulk-ads/shared';
import { BillingProvider, SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { PolarService } from './polar.service';
import { CreditsService } from './credits.service';

const PAID_PLANS: PaidBillingPlanId[] = ['starter', 'pro', 'agency'];

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private prisma: PrismaService,
    private polar: PolarService,
    private credits: CreditsService,
  ) {}

  async listPlans(): Promise<{
    plans: BillingPlanSummary[];
    polarConfigured: boolean;
    polarSyncError: string | null;
  }> {
    let polarSyncError: string | null = null;
    const plans = await Promise.all(
      (Object.keys(BILLING_PLANS) as BillingPlanId[]).map(async (id) => {
        const plan = BILLING_PLANS[id];
        const polarProductId = id === 'free' ? null : this.polar.productIdForPlan(id);
        const base: BillingPlanSummary = {
          id,
          name: plan.name,
          price: plan.price,
          priceCents: id === 'free' ? 0 : null,
          currency: 'USD',
          period: plan.period,
          description: plan.description,
          features: plan.features,
          polarProductId,
          polarProductName: null,
          checkoutEnabled: id !== 'free' && this.polar.isConfigured() && Boolean(polarProductId),
          priceSource: 'fallback',
          monthlyCreditGrant: PLAN_ENTITLEMENTS[id].monthlyCreditGrant,
        };

        if (!polarProductId || !this.polar.isConfigured()) {
          return base;
        }

        try {
          const product = await this.polar.getProduct(polarProductId);
          const live = this.polar.extractFixedPrice(product as never);
          if (!live) {
            polarSyncError =
              polarSyncError ??
              `Polar product ${polarProductId} has no fixed price. Add a monthly price in Polar.`;
            return base;
          }

          return {
            ...base,
            name: live.name || plan.name,
            description: live.description || plan.description,
            price: live.priceCents / 100,
            priceCents: live.priceCents,
            currency: live.currency,
            period: live.period,
            polarProductName: live.name,
            checkoutEnabled: true,
            priceSource: 'polar' as const,
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`Failed to load Polar product ${polarProductId}: ${message}`);
          if (/401|invalid_token|expired|revoked/i.test(message)) {
            polarSyncError =
              'Polar access token is invalid or expired. Create a new Organization Access Token in Polar and update POLAR_ACCESS_TOKEN.';
          } else if (!polarSyncError) {
            polarSyncError = `Could not load Polar product prices (${message}). Check POLAR_MODE matches the dashboard (sandbox vs production).`;
          }
          return base;
        }
      }),
    );

    return {
      plans,
      polarConfigured: this.polar.isConfigured(),
      polarSyncError,
    };
  }

  async getSubscription(user: AuthUser): Promise<OrganizationSubscriptionSummary> {
    // Keep local row in sync with Polar (covers missed webhooks / success redirects).
    if (this.polar.isConfigured()) {
      await this.syncOrgFromPolar(user.orgId);
    }

    const row = await this.ensureSubscription(user.orgId);

    let cancelAtPeriodEnd = false;
    if (row.polarSubscriptionId && this.polar.isConfigured()) {
      try {
        const sub = await this.polar.getClient().subscriptions.get({ id: row.polarSubscriptionId });
        cancelAtPeriodEnd = sub.cancelAtPeriodEnd;
      } catch (error) {
        this.logger.warn(`Could not refresh Polar subscription ${row.polarSubscriptionId}: ${String(error)}`);
      }
    }

    return this.toSubscriptionSummary(row, cancelAtPeriodEnd, user.orgId);
  }

  /**
   * Pull the org's Polar subscription into local DB.
   * Used after checkout success when webhooks can't reach localhost.
   */
  async confirmCheckout(user: AuthUser): Promise<OrganizationSubscriptionSummary> {
    this.assertBillingAdmin(user);
    if (!this.polar.isConfigured()) {
      throw new BadRequestException('Polar billing is not configured yet');
    }

    await this.ensureSubscription(user.orgId);
    await this.syncOrgFromPolar(user.orgId);
    return this.getSubscription(user);
  }

  /** Best-effort pull of Polar active subscription for an organization. */
  private async syncOrgFromPolar(organizationId: string): Promise<void> {
    try {
      const state = await this.polar.getClient().customers.getStateExternal({
        externalId: organizationId,
      });
      const active = state.activeSubscriptions?.[0];
      if (!active) return;
      await this.syncSubscriptionFromPolar({
        id: active.id,
        status: active.status,
        productId: active.productId,
        customerId: state.id,
        currentPeriodStart: new Date(active.currentPeriodStart),
        currentPeriodEnd: new Date(active.currentPeriodEnd),
        cancelAtPeriodEnd: active.cancelAtPeriodEnd,
        metadata: { organizationId },
        customer: { externalId: organizationId },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/404|not found|ResourceNotFound/i.test(message)) {
        this.logger.warn(`syncOrgFromPolar ${organizationId}: ${message}`);
      }
    }
  }

  async getCredits(user: AuthUser) {
    await this.ensureSubscription(user.orgId);
    return this.credits.getWalletSummary(user.orgId);
  }

  async createCheckout(user: AuthUser, planId: PaidBillingPlanId) {
    this.assertBillingAdmin(user);
    if (!PAID_PLANS.includes(planId)) {
      throw new BadRequestException('Invalid plan');
    }

    const productId = this.polar.productIdForPlan(planId);
    if (!productId) {
      throw new BadRequestException(`Polar product is not configured for plan "${planId}"`);
    }

    await this.ensureSubscription(user.orgId);
    const frontendUrl = this.polar.frontendUrl();
    const checkout = await this.polar.getClient().checkouts.create({
      products: [productId],
      externalCustomerId: user.orgId,
      customerEmail: user.email,
      successUrl: `${frontendUrl}/settings?tab=billing&checkout=success`,
      returnUrl: `${frontendUrl}/settings?tab=billing`,
      metadata: {
        organizationId: user.orgId,
        planId,
      },
    });

    return { url: checkout.url, checkoutId: checkout.id };
  }

  async createPortalSession(user: AuthUser) {
    this.assertBillingAdmin(user);
    if (!this.polar.isConfigured()) {
      throw new BadRequestException('Polar billing is not configured yet');
    }

    const row = await this.ensureSubscription(user.orgId);
    const frontendUrl = this.polar.frontendUrl();
    const session = row.polarCustomerId
      ? await this.polar.getClient().customerSessions.create({
          customerId: row.polarCustomerId,
          returnUrl: `${frontendUrl}/settings?tab=billing`,
        })
      : await this.polar.getClient().customerSessions.create({
          externalCustomerId: user.orgId,
          returnUrl: `${frontendUrl}/settings?tab=billing`,
        });

    if (!row.polarCustomerId) {
      await this.prisma.organizationSubscription.update({
        where: { organizationId: user.orgId },
        data: { polarCustomerId: session.customerId },
      });
    }

    return { url: session.customerPortalUrl };
  }

  async syncSubscriptionFromPolar(subscription: {
    id: string;
    status: string;
    productId: string;
    customerId: string;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    cancelAtPeriodEnd: boolean;
    metadata?: Record<string, unknown>;
    customer?: { externalId?: string | null };
  }) {
    const organizationId = await this.resolveOrganizationId(subscription);
    if (!organizationId) {
      this.logger.warn(`Polar subscription ${subscription.id} has no organization mapping`);
      return;
    }

    const plan = this.mapPlan(subscription.productId, subscription.status);
    await this.prisma.organizationSubscription.upsert({
      where: { organizationId },
      create: {
        organizationId,
        provider: BillingProvider.POLAR,
        plan,
        status: this.mapStatus(subscription.status, subscription.cancelAtPeriodEnd),
        polarCustomerId: subscription.customerId,
        polarSubscriptionId: subscription.id,
        polarProductId: subscription.productId,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
      },
      update: {
        provider: BillingProvider.POLAR,
        plan,
        status: this.mapStatus(subscription.status, subscription.cancelAtPeriodEnd),
        polarCustomerId: subscription.customerId,
        polarSubscriptionId: subscription.id,
        polarProductId: subscription.productId,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
      },
    });

    await this.credits.ensurePeriodGrant(
      organizationId,
      this.credits.planIdFromEnum(plan),
    );
  }

  async revokeSubscription(subscription: {
    id: string;
    customerId: string;
    metadata?: Record<string, unknown>;
    customer?: { externalId?: string | null };
  }) {
    const organizationId =
      (await this.resolveOrganizationId(subscription)) ??
      (
        await this.prisma.organizationSubscription.findFirst({
          where: { polarSubscriptionId: subscription.id },
          select: { organizationId: true },
        })
      )?.organizationId ??
      null;

    if (!organizationId) {
      this.logger.warn(`Polar revoke ${subscription.id} has no organization mapping`);
      return;
    }

    await this.prisma.organizationSubscription.upsert({
      where: { organizationId },
      create: {
        organizationId,
        provider: BillingProvider.POLAR,
        plan: SubscriptionPlan.FREE,
        status: SubscriptionStatus.CANCELED,
        polarCustomerId: subscription.customerId,
      },
      update: {
        provider: BillingProvider.POLAR,
        plan: SubscriptionPlan.FREE,
        status: SubscriptionStatus.CANCELED,
        polarSubscriptionId: null,
        polarProductId: null,
        currentPeriodEnd: null,
        polarCustomerId: subscription.customerId,
      },
    });
    await this.credits.grantForPlanChange(organizationId, 'free');
  }

  private async ensureSubscription(organizationId: string) {
    return this.prisma.organizationSubscription.upsert({
      where: { organizationId },
      create: { organizationId },
      update: {},
    });
  }

  private async toSubscriptionSummary(
    row: {
      plan: SubscriptionPlan;
      status: SubscriptionStatus;
      polarCustomerId: string | null;
      polarSubscriptionId: string | null;
      polarProductId: string | null;
      currentPeriodEnd: Date | null;
    },
    cancelAtPeriodEnd: boolean,
    organizationId: string,
  ): Promise<OrganizationSubscriptionSummary> {
    const credits = await this.credits.getWalletSummary(organizationId);
    return {
      plan: row.plan.toLowerCase() as BillingPlanId,
      status: row.status.toLowerCase(),
      polarConfigured: this.polar.isConfigured(),
      polarCustomerId: row.polarCustomerId,
      polarSubscriptionId: row.polarSubscriptionId,
      polarProductId: row.polarProductId,
      periodEnd: row.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd,
      credits,
    };
  }

  private async resolveOrganizationId(subscription: {
    metadata?: Record<string, unknown>;
    customer?: { externalId?: string | null };
  }) {
    if (typeof subscription.metadata?.organizationId === 'string') {
      return subscription.metadata.organizationId;
    }
    if (subscription.customer?.externalId) {
      return subscription.customer.externalId;
    }
    return null;
  }

  private assertBillingAdmin(user: AuthUser) {
    if (user.orgRole !== 'OWNER' && user.orgRole !== 'ADMIN' && !user.isPlatformSuperAdmin) {
      throw new ForbiddenException('Only organization owners or admins can manage billing');
    }
  }

  private mapPlan(productId: string, status: string): SubscriptionPlan {
    if (status === 'canceled' || status === 'incomplete_expired' || status === 'unpaid') {
      return SubscriptionPlan.FREE;
    }
    switch (this.polar.planForProductId(productId)) {
      case 'starter':
        return SubscriptionPlan.STARTER;
      case 'pro':
        return SubscriptionPlan.PRO;
      case 'agency':
        return SubscriptionPlan.AGENCY;
      default:
        return SubscriptionPlan.FREE;
    }
  }

  private mapStatus(status: string, cancelAtPeriodEnd: boolean): SubscriptionStatus {
    switch (status) {
      case 'trialing':
        return SubscriptionStatus.TRIALING;
      case 'active':
        return cancelAtPeriodEnd ? SubscriptionStatus.CANCELED : SubscriptionStatus.ACTIVE;
      case 'past_due':
      case 'unpaid':
        return SubscriptionStatus.PAST_DUE;
      case 'canceled':
        return SubscriptionStatus.CANCELED;
      case 'incomplete':
      case 'incomplete_expired':
        return SubscriptionStatus.INCOMPLETE;
      default:
        return SubscriptionStatus.ACTIVE;
    }
  }
}

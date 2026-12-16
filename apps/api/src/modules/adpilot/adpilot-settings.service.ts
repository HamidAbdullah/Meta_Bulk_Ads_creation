import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdpilotHomeService } from './adpilot-home.service';

@Injectable()
export class AdpilotSettingsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private home: AdpilotHomeService,
  ) {}

  async getEconomics(user: AuthUser) {
    const row = await this.prisma.economicsConfig.findUnique({
      where: { organizationId: user.orgId },
    });
    return {
      marginPercent: row?.marginPercent ?? null,
      cogsMode: row?.cogsMode ?? null,
      breakevenRoas: row?.breakevenRoas ?? null,
      targetCpa: row?.targetCpa ?? null,
      currency: row?.currency ?? 'USD',
      spendCapDaily: row?.spendCapDaily ?? null,
    };
  }

  async updateEconomics(
    user: AuthUser,
    body: {
      marginPercent?: number | null;
      cogsMode?: string | null;
      breakevenRoas?: number | null;
      targetCpa?: number | null;
      currency?: string;
      spendCapDaily?: number | null;
    },
  ) {
    const row = await this.prisma.economicsConfig.upsert({
      where: { organizationId: user.orgId },
      create: {
        organizationId: user.orgId,
        marginPercent: body.marginPercent ?? null,
        cogsMode: body.cogsMode ?? null,
        breakevenRoas: body.breakevenRoas ?? null,
        targetCpa: body.targetCpa ?? null,
        currency: body.currency ?? 'USD',
        spendCapDaily: body.spendCapDaily ?? null,
      },
      update: {
        ...(body.marginPercent !== undefined ? { marginPercent: body.marginPercent } : {}),
        ...(body.cogsMode !== undefined ? { cogsMode: body.cogsMode } : {}),
        ...(body.breakevenRoas !== undefined ? { breakevenRoas: body.breakevenRoas } : {}),
        ...(body.targetCpa !== undefined ? { targetCpa: body.targetCpa } : {}),
        ...(body.currency !== undefined ? { currency: body.currency } : {}),
        ...(body.spendCapDaily !== undefined ? { spendCapDaily: body.spendCapDaily } : {}),
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'ECONOMICS_UPDATED',
      resource: 'EconomicsConfig',
      resourceId: row.id,
    });
    return this.getEconomics(user);
  }

  async getIntegrations(user: AuthUser) {
    const stores = await this.prisma.storeConnection.findMany({
      where: { organizationId: user.orgId },
    });
    const shopify = stores.find((s: { provider: string }) => s.provider === 'SHOPIFY');
    return {
      meta: { connected: true, href: '/meta-assets' },
      shopify: shopify
        ? {
            id: shopify.id,
            status: shopify.status,
            shopDomain: shopify.shopDomain,
            lastSyncedAt: shopify.lastSyncedAt?.toISOString() ?? null,
          }
        : {
            status: 'disconnected',
            shopDomain: null,
            lastSyncedAt: null,
          },
      slack: { connected: false, note: 'Slack pushes Affects you Pulse alerts the day they ship' },
    };
  }

  /**
   * Registers Shopify for Truth Layer / new-vs-existing.
   * Full OAuth + order ingest lands with the Shopify companion doc; this enables the store
   * connection so Audiences can leave the “disconnected” gate and hold purchases in Unmatched.
   */
  async connectShopify(user: AuthUser, body: { shopDomain: string }) {
    const domain = body.shopDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '');
    if (!domain) {
      throw new BadRequestException('Shop domain is required (e.g. my-store.myshopify.com)');
    }

    const existing = await this.prisma.storeConnection.findFirst({
      where: { organizationId: user.orgId, provider: 'SHOPIFY' },
    });

    const row = existing
      ? await this.prisma.storeConnection.update({
          where: { id: existing.id },
          data: {
            shopDomain: domain,
            status: 'connected',
            lastSyncedAt: new Date(),
            metadata: { matchingPipeline: 'pending_order_ingest' },
          },
        })
      : await this.prisma.storeConnection.create({
          data: {
            organizationId: user.orgId,
            provider: 'SHOPIFY',
            shopDomain: domain,
            status: 'connected',
            lastSyncedAt: new Date(),
            metadata: { matchingPipeline: 'pending_order_ingest' },
          },
        });

    await this.audit.log({
      userId: user.id,
      action: 'SHOPIFY_CONNECTED',
      resource: 'StoreConnection',
      resourceId: row.id,
      metadata: { shopDomain: domain },
    });

    return this.getIntegrations(user);
  }

  async disconnectShopify(user: AuthUser) {
    await this.prisma.storeConnection.updateMany({
      where: { organizationId: user.orgId, provider: 'SHOPIFY' },
      data: { status: 'disconnected', accessTokenEnc: null },
    });
    await this.audit.log({
      userId: user.id,
      action: 'SHOPIFY_DISCONNECTED',
      resource: 'StoreConnection',
    });
    return this.getIntegrations(user);
  }

  async getTrackingHealth(
    user: AuthUser,
    metaAccountId?: string,
  ): Promise<{
    status: string;
    pixelConfigured: boolean;
    capiConfigured: boolean;
    dedupHealthy: boolean | null;
    metaPurchases7d: number | null;
    storePurchases7d: number | null;
    mismatchPct: number | null;
    message?: string;
    details?: unknown;
    createdAt?: string;
  }> {
    const latest = await this.prisma.trackingHealthSnapshot.findFirst({
      where: {
        organizationId: user.orgId,
        ...(metaAccountId ? { metaAccountId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!latest) {
      return {
        status: 'unknown',
        pixelConfigured: false,
        capiConfigured: false,
        dedupHealthy: null,
        metaPurchases7d: null,
        storePurchases7d: null,
        mismatchPct: null,
        message:
          'Tracking health runs after Meta + store are connected. Pixel/CAPI diagnostics and purchase reconciliation will appear here.',
      };
    }

    return {
      status: latest.status,
      pixelConfigured: latest.pixelConfigured,
      capiConfigured: latest.capiConfigured,
      dedupHealthy: latest.dedupHealthy,
      metaPurchases7d: latest.metaPurchases7d,
      storePurchases7d: latest.storePurchases7d,
      mismatchPct: latest.mismatchPct,
      details: latest.details,
      createdAt: latest.createdAt.toISOString(),
    };
  }

  async runInstantAudit(user: AuthUser, metaAccountId?: string) {
    const home = await this.home.getHome(user, metaAccountId, 'last_7d');
    const findings = [
      ...('needsAttention' in home ? home.needsAttention : []).map((n) => ({
        type: n.source ?? 'diagnosis',
        title: n.title,
        evidence: n.evidence,
        severity: n.severity,
      })),
    ];

    const score = 'health' in home ? home.health.score : 40;
    const audit = await this.prisma.instantAudit.create({
      data: {
        organizationId: user.orgId,
        metaAccountId: metaAccountId ?? null,
        status: 'completed',
        findings,
        score,
        completedAt: new Date(),
      },
    });

    await this.audit.log({
      userId: user.id,
      action: 'INSTANT_AUDIT_COMPLETED',
      resource: 'InstantAudit',
      resourceId: audit.id,
      metadata: { score, findingCount: findings.length },
    });

    return {
      id: audit.id,
      score,
      status: 'completed',
      findings,
      completedAt: audit.completedAt?.toISOString(),
      message: 'Free instant audit complete — wasted spend, fatigue, overlap, and tracking issues surfaced before any paywall.',
    };
  }
}

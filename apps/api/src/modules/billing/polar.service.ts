import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Polar } from '@polar-sh/sdk';

@Injectable()
export class PolarService {
  private readonly logger = new Logger(PolarService.name);
  private readonly client: Polar | null;

  constructor(private config: ConfigService) {
    const accessToken = this.config.get<string>('POLAR_ACCESS_TOKEN');
    if (!accessToken) {
      this.client = null;
      this.logger.warn('POLAR_ACCESS_TOKEN is not set — billing checkout is disabled');
      return;
    }

    const mode = this.config.get<string>('POLAR_MODE') ?? 'sandbox';
    this.client = new Polar({
      accessToken,
      server: mode === 'production' ? 'production' : 'sandbox',
    });
  }

  isConfigured(): boolean {
    return this.client != null;
  }

  getClient(): Polar {
    if (!this.client) {
      throw new Error('Polar is not configured. Set POLAR_ACCESS_TOKEN in the API environment.');
    }
    return this.client;
  }

  productIdForPlan(planId: string): string | null {
    const key = planId.toUpperCase();
    return this.config.get<string>(`POLAR_PRODUCT_${key}`)?.trim() || null;
  }

  planForProductId(productId: string): 'starter' | 'pro' | 'agency' | 'free' {
    const starter = this.productIdForPlan('starter');
    const pro = this.productIdForPlan('pro');
    const agency = this.productIdForPlan('agency');
    if (productId === starter) return 'starter';
    if (productId === pro) return 'pro';
    if (productId === agency) return 'agency';
    return 'free';
  }

  async getProduct(productId: string) {
    return this.getClient().products.get({ id: productId });
  }

  /**
   * Extract fixed recurring price from a Polar product (amount is in cents).
   */
  extractFixedPrice(product: {
    name: string;
    description?: string | null;
    prices: Array<Record<string, unknown>>;
    recurringInterval?: string | null;
  }): {
    name: string;
    description: string | null;
    priceCents: number;
    currency: string;
    period: string;
  } | null {
    const fixed = product.prices.find(
      (p) => p.amountType === 'fixed' && typeof p.priceAmount === 'number' && !p.isArchived,
    );
    if (!fixed || typeof fixed.priceAmount !== 'number') return null;

    const interval =
      (typeof product.recurringInterval === 'string' && product.recurringInterval) ||
      (typeof fixed.recurringInterval === 'string' && fixed.recurringInterval) ||
      'month';

    return {
      name: product.name,
      description: product.description ?? null,
      priceCents: fixed.priceAmount,
      currency: typeof fixed.priceCurrency === 'string' ? fixed.priceCurrency.toUpperCase() : 'USD',
      period: interval === 'year' ? 'year' : 'month',
    };
  }

  frontendUrl(): string {
    return (
      this.config.get<string>('FRONTEND_URL') ??
      this.config.get<string>('WEB_URL') ??
      'http://localhost:3000'
    );
  }
}

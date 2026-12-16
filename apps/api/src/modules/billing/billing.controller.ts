import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { validateEvent, WebhookVerificationError } from './polar-webhooks';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { BillingService } from './billing.service';
import { CreditsService } from './credits.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

type RawBodyRequest = Request & { body: Buffer | Record<string, unknown> };

type PolarSubscriptionPayload = {
  id: string;
  status: string;
  productId: string;
  customerId: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  metadata?: Record<string, unknown>;
  customer?: { externalId?: string | null };
};

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    private billing: BillingService,
    private credits: CreditsService,
    private config: ConfigService,
  ) {}

  @Public()
  @Get('plans')
  listPlans() {
    return this.billing.listPlans();
  }

  @ApiBearerAuth()
  @Get('subscription')
  getSubscription(@CurrentUser() user: AuthUser) {
    return this.billing.getSubscription(user);
  }

  @ApiBearerAuth()
  @Post('checkout')
  createCheckout(@CurrentUser() user: AuthUser, @Body() body: CreateCheckoutDto) {
    return this.billing.createCheckout(user, body.planId);
  }

  @ApiBearerAuth()
  @Post('portal')
  createPortal(@CurrentUser() user: AuthUser) {
    return this.billing.createPortalSession(user);
  }

  @ApiBearerAuth()
  @Get('credits')
  getCredits(@CurrentUser() user: AuthUser) {
    return this.billing.getCredits(user);
  }

  @ApiBearerAuth()
  @Get('credits/summary')
  getCreditsSummary(@CurrentUser() user: AuthUser) {
    return this.credits.getSummary(user.orgId);
  }

  @ApiBearerAuth()
  @Get('credits/history')
  getCreditsHistory(
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.credits.getHistory(user.orgId, {
      from,
      to,
      type,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @ApiBearerAuth()
  @Get('credits/jobs/:jobId')
  getJobCredits(@CurrentUser() user: AuthUser, @Param('jobId') jobId: string) {
    return this.credits.getJobCreditStats(jobId, user.orgId);
  }

  @ApiBearerAuth()
  @Post('credits/estimate')
  estimateCredits(
    @Body() body: { images?: number; videos?: number; carousels?: number },
  ) {
    return this.credits.estimatePublishCost({
      images: body.images ?? 0,
      videos: body.videos ?? 0,
      carousels: body.carousels ?? 0,
    });
  }

  @ApiBearerAuth()
  @Post('topups')
  createTopup() {
    throw new BadRequestException(
      'Credit top-ups are coming soon. Upgrade your plan for a larger monthly grant.',
    );
  }

  @ApiBearerAuth()
  @Post('confirm-checkout')
  confirmCheckout(@CurrentUser() user: AuthUser) {
    return this.billing.confirmCheckout(user);
  }

  @Public()
  @Post('webhooks/polar')
  async handlePolarWebhook(
    @Req() req: RawBodyRequest,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    const secret = this.config.get<string>('POLAR_WEBHOOK_SECRET');
    if (!secret) {
      throw new BadRequestException('Polar webhook secret is not configured');
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([key, value]) => [
        key.toLowerCase(),
        Array.isArray(value) ? value[0] : value ?? '',
      ]),
    );

    try {
      const event = validateEvent(rawBody, normalizedHeaders, secret) as {
        type: string;
        data: PolarSubscriptionPayload;
      };

      switch (event.type) {
        case 'subscription.active':
        case 'subscription.updated':
        case 'subscription.canceled':
        case 'subscription.past_due':
        case 'subscription.uncanceled':
          await this.billing.syncSubscriptionFromPolar(event.data);
          break;
        case 'subscription.revoked':
          await this.billing.revokeSubscription(event.data);
          break;
        default:
          break;
      }

      return { received: true };
    } catch (error) {
      if (error instanceof WebhookVerificationError) {
        throw new BadRequestException('Invalid Polar webhook signature');
      }
      throw error;
    }
  }
}

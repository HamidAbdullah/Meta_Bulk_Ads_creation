import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from './meta-api.service';
import { AuditService } from '../audit/audit.service';
import { ConnectTokenDto } from './dto/connect-token.dto';
import { isMockMeta } from '../../config/local.config';

@Injectable()
export class MetaService {
  private oauthStates = new Map<string, { userId: string; expiresAt: number }>();

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private config: ConfigService,
    private audit: AuditService,
  ) {}

  resolveOAuthState(state: string): { userId: string } {
    const stored = this.oauthStates.get(state);
    if (!stored || stored.expiresAt < Date.now()) {
      throw new Error('Invalid OAuth state');
    }
    return { userId: stored.userId };
  }

  getConnectUrl(userId: string): { url: string; state: string } {
    if (!this.config.get('META_APP_ID')) {
      throw new BadRequestException(
        'META_APP_ID is not configured. Use "Connect with Access Token" or set META_APP_ID in apps/api/.env',
      );
    }
    const state = randomBytes(24).toString('hex');
    this.oauthStates.set(state, { userId, expiresAt: Date.now() + 600000 });
    return { url: this.metaApi.getOAuthUrl(state), state };
  }

  /** Connect using a User access token (best for testing — from Graph API Explorer) */
  async connectWithAccessToken(userId: string, dto: ConnectTokenDto) {
    const accessToken = dto.accessToken.trim();
    await this.metaApi.validateAccessToken(accessToken);

    let accounts = await this.metaApi.getAdAccounts(accessToken);
    if (dto.adAccountId) {
      const target = dto.adAccountId.replace(/^act_/, '');
      accounts = accounts.filter((a) => a.id.replace(/^act_/, '') === target);
      if (!accounts.length) {
        throw new BadRequestException(`Ad account ${dto.adAccountId} not found for this token`);
      }
    }

    if (!accounts.length) {
      throw new BadRequestException('No ad accounts found for this token. Check ads_management permission.');
    }

    const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    const saved = [];
    for (const account of accounts) {
      const metaAccountId = account.id.replace(/^act_/, '');
      const record = await this.prisma.metaAccount.upsert({
        where: { userId_metaAccountId: { userId, metaAccountId } },
        update: {
          accessToken,
          tokenExpiresAt: expiresAt,
          accountName: account.name,
          isActive: true,
        },
        create: {
          userId,
          metaUserId: userId,
          metaAccountId,
          accountName: account.name,
          accessToken,
          tokenExpiresAt: expiresAt,
        },
      });
      saved.push(record);
    }

    await this.audit.log({
      userId,
      action: 'META_CONNECT_TOKEN',
      resource: 'meta_account',
      metadata: { count: saved.length, mock: isMockMeta() },
    });

    return { connected: saved.length, accounts: saved };
  }

  getConnectionMode(): { mockMeta: boolean; oauthAvailable: boolean } {
    return {
      mockMeta: isMockMeta(),
      oauthAvailable: Boolean(this.config.get('META_APP_ID') && this.config.get('META_APP_SECRET')),
    };
  }

  async handleOAuthCallback(code: string, state: string, userId: string) {
    const stored = this.oauthStates.get(state);
    if (!stored || stored.userId !== userId || stored.expiresAt < Date.now()) {
      throw new Error('Invalid OAuth state');
    }
    this.oauthStates.delete(state);

    const short = await this.metaApi.exchangeCodeForToken(code);
    const long = await this.metaApi.getLongLivedToken(short.accessToken);
    const accounts = await this.metaApi.getAdAccounts(long.accessToken);

    const expiresAt = long.expiresIn
      ? new Date(Date.now() + long.expiresIn * 1000)
      : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);

    const saved = [];
    for (const account of accounts) {
      const metaAccountId = account.id.replace('act_', '');
      const record = await this.prisma.metaAccount.upsert({
        where: { userId_metaAccountId: { userId, metaAccountId } },
        update: {
          accessToken: long.accessToken,
          tokenExpiresAt: expiresAt,
          accountName: account.name,
          isActive: true,
        },
        create: {
          userId,
          metaUserId: userId,
          metaAccountId,
          accountName: account.name,
          accessToken: long.accessToken,
          tokenExpiresAt: expiresAt,
        },
      });
      saved.push(record);
    }

    await this.audit.log({
      userId,
      action: 'META_CONNECT',
      resource: 'meta_account',
      metadata: { count: saved.length },
    });

    return saved;
  }

  async listAccounts(userId: string) {
    return this.prisma.metaAccount.findMany({
      where: { userId, isActive: true },
      select: {
        id: true,
        metaAccountId: true,
        accountName: true,
        tokenExpiresAt: true,
        createdAt: true,
      },
    });
  }

  async listCampaigns(userId: string, metaAccountDbId: string) {
    await this.getAccountForUser(userId, metaAccountDbId);
    return this.prisma.campaign.findMany({
      where: { metaAccountId: metaAccountDbId },
      select: { id: true, name: true, metaCampaignId: true, status: true },
      orderBy: { name: 'asc' },
    });
  }

  async listAdSets(userId: string, campaignDbId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignDbId },
      include: { metaAccount: true },
    });
    if (!campaign || campaign.metaAccount.userId !== userId) {
      throw new NotFoundException('Campaign not found');
    }
    return this.prisma.adSet.findMany({
      where: { campaignId: campaignDbId },
      select: { id: true, name: true, metaAdSetId: true, status: true },
      orderBy: { name: 'asc' },
    });
  }

  async syncCampaigns(userId: string, metaAccountId: string) {
    const account = await this.getAccountForUser(userId, metaAccountId);
    const campaigns = await this.metaApi.getCampaigns(account.accessToken, account.metaAccountId);

    const results = [];
    for (const c of campaigns) {
      const record = await this.prisma.campaign.upsert({
        where: {
          metaAccountId_metaCampaignId: {
            metaAccountId: account.id,
            metaCampaignId: c.id,
          },
        },
        update: { name: c.name, status: c.status, syncedAt: new Date() },
        create: {
          metaAccountId: account.id,
          metaCampaignId: c.id,
          name: c.name,
          status: c.status,
          syncedAt: new Date(),
        },
      });
      results.push(record);
    }
    return results;
  }

  async syncAdSets(userId: string, campaignId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId },
      include: { metaAccount: true },
    });
    if (!campaign || campaign.metaAccount.userId !== userId) {
      throw new NotFoundException('Campaign not found');
    }

    const adSets = await this.metaApi.getAdSets(
      campaign.metaAccount.accessToken,
      campaign.metaCampaignId,
    );

    const results = [];
    for (const a of adSets) {
      const record = await this.prisma.adSet.upsert({
        where: { campaignId_metaAdSetId: { campaignId: campaign.id, metaAdSetId: a.id } },
        update: { name: a.name, status: a.status, syncedAt: new Date() },
        create: {
          campaignId: campaign.id,
          metaAdSetId: a.id,
          name: a.name,
          status: a.status,
          syncedAt: new Date(),
        },
      });
      results.push(record);
    }
    return results;
  }

  async getAccessToken(metaAccountDbId: string): Promise<string> {
    const account = await this.prisma.metaAccount.findUnique({ where: { id: metaAccountDbId } });
    if (!account) throw new NotFoundException('Meta account not found');
    if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) {
      throw new Error('Meta token expired - reconnect required');
    }
    return account.accessToken;
  }

  private async getAccountForUser(userId: string, id: string) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id, userId, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');
    return account;
  }
}

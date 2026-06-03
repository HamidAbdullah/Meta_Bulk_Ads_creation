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

  getConnectionMode(): {
    mockMeta: boolean;
    oauthAvailable: boolean;
    systemTokenMode: boolean;
  } {
    return {
      mockMeta: isMockMeta(),
      oauthAvailable: Boolean(this.config.get('META_APP_ID') && this.config.get('META_APP_SECRET')),
      systemTokenMode: this.isSystemTokenMode(),
    };
  }

  getSystemAccessToken(): string | undefined {
    return this.config.get('META_SYSTEM_USER_ACCESS_TOKEN')?.trim() || undefined;
  }

  isSystemTokenMode(): boolean {
    return Boolean(this.getSystemAccessToken());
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
    if (this.isSystemTokenMode()) {
      return this.syncSystemMetaAccounts(userId);
    }

    const all = await this.prisma.metaAccount.findMany({
      where: { userId, isActive: true },
      select: {
        id: true,
        metaAccountId: true,
        accountName: true,
        tokenExpiresAt: true,
        createdAt: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    const seen = new Set<string>();
    return all.filter((account) => {
      if (seen.has(account.metaAccountId)) return false;
      seen.add(account.metaAccountId);
      return true;
    });
  }

  /** Import every ad account the system user token can access (shown in UI dropdown). */
  async syncSystemMetaAccounts(userId: string) {
    const systemToken = this.getSystemAccessToken();
    if (!systemToken) return [];

    const remoteAccounts = await this.metaApi.getAdAccounts(systemToken);
    const results = [];

    for (const remote of remoteAccounts) {
      const metaAccountId = remote.id.replace(/^act_/, '');
      const record = await this.prisma.metaAccount.upsert({
        where: { userId_metaAccountId: { userId, metaAccountId } },
        update: {
          accessToken: systemToken,
          tokenExpiresAt: null,
          accountName: remote.name,
          isActive: true,
        },
        create: {
          userId,
          metaUserId: 'system',
          metaAccountId,
          accountName: remote.name,
          accessToken: systemToken,
          tokenExpiresAt: null,
        },
        select: {
          id: true,
          metaAccountId: true,
          accountName: true,
          tokenExpiresAt: true,
          createdAt: true,
        },
      });
      results.push(record);
    }

    return results.sort((a, b) => (a.accountName ?? '').localeCompare(b.accountName ?? ''));
  }

  async listCampaigns(userId: string, metaAccountDbId: string) {
    await this.getAccountForUser(userId, metaAccountDbId);
    return this.prisma.campaign.findMany({
      where: { metaAccountId: metaAccountDbId },
      select: { id: true, name: true, metaCampaignId: true, status: true, objective: true },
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
      select: {
        id: true,
        name: true,
        metaAdSetId: true,
        status: true,
        optimizationGoal: true,
        destinationType: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  async syncCampaigns(userId: string, metaAccountId: string) {
    const account = await this.getAccountForUser(userId, metaAccountId);
    const accessToken = await this.getAccessToken(account.id);
    const campaigns = await this.metaApi.getCampaigns(accessToken, account.metaAccountId);

    const results = [];
    for (const c of campaigns) {
      const record = await this.prisma.campaign.upsert({
        where: {
          metaAccountId_metaCampaignId: {
            metaAccountId: account.id,
            metaCampaignId: c.id,
          },
        },
        update: { name: c.name, status: c.status, objective: c.objective ?? null, syncedAt: new Date() },
        create: {
          metaAccountId: account.id,
          metaCampaignId: c.id,
          name: c.name,
          status: c.status,
          objective: c.objective ?? null,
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

    const accessToken = await this.getAccessToken(campaign.metaAccount.id);
    const adSets = await this.metaApi.getAdSets(accessToken, campaign.metaCampaignId);

    const results = [];
    for (const a of adSets) {
      const record = await this.prisma.adSet.upsert({
        where: { campaignId_metaAdSetId: { campaignId: campaign.id, metaAdSetId: a.id } },
        update: {
          name: a.name,
          status: a.status,
          optimizationGoal: a.optimization_goal ?? null,
          destinationType: a.destination_type ?? null,
          syncedAt: new Date(),
        },
        create: {
          campaignId: campaign.id,
          metaAdSetId: a.id,
          name: a.name,
          status: a.status,
          optimizationGoal: a.optimization_goal ?? null,
          destinationType: a.destination_type ?? null,
          syncedAt: new Date(),
        },
      });
      results.push(record);
    }
    return results;
  }

  async getAccessToken(metaAccountDbId: string): Promise<string> {
    const systemToken = this.getSystemAccessToken();
    if (systemToken) return systemToken;

    const account = await this.prisma.metaAccount.findUnique({ where: { id: metaAccountDbId } });
    if (!account) throw new NotFoundException('Meta account not found');
    if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) {
      throw new Error('Meta token expired - reconnect required');
    }
    return account.accessToken;
  }

  getPageId(): string {
    const pageId = this.config.get('META_PAGE_ID') ?? (isMockMeta() ? 'mock-page-id' : undefined);
    if (!pageId) {
      throw new BadRequestException('META_PAGE_ID is required in apps/api/.env');
    }
    return pageId;
  }

  async resolveInstagramUserId(accessToken: string): Promise<string> {
    const configured = this.config.get('META_INSTAGRAM_USER_ID')?.trim();
    if (configured) return configured;

    if (isMockMeta()) return 'mock-instagram-user-id';

    const pageId = this.getPageId();
    const ig = await this.metaApi.getInstagramBusinessAccount(accessToken, pageId);
    if (!ig?.id) {
      throw new BadRequestException(
        'Instagram account is not linked to your Facebook Page. Link Instagram in Meta Business Settings or set META_INSTAGRAM_USER_ID in apps/api/.env',
      );
    }
    return ig.id;
  }

  async getInstagramStatus(accessToken?: string) {
    const pageId = this.config.get('META_PAGE_ID');
    const configured = Boolean(this.config.get('META_INSTAGRAM_USER_ID')?.trim());
    if (configured) {
      return {
        pageId,
        instagramUserId: this.config.get('META_INSTAGRAM_USER_ID'),
        source: 'env' as const,
        ready: true,
      };
    }
    if (!accessToken || !pageId || isMockMeta()) {
      return {
        pageId,
        instagramUserId: isMockMeta() ? 'mock-instagram-user-id' : null,
        source: 'mock' as const,
        ready: isMockMeta(),
      };
    }
    const ig = await this.metaApi.getInstagramBusinessAccount(accessToken, pageId);
    if (ig?.id) {
      return {
        pageId,
        instagramUserId: ig.id,
        instagramUsername: ig.username,
        source: 'page' as const,
        ready: true,
      };
    }
    return {
      pageId,
      instagramUserId: null,
      source: 'page' as const,
      ready: false,
      message:
        'Instagram account not found for this Page. Link Instagram in Meta Business Settings or set META_INSTAGRAM_USER_ID in apps/api/.env',
    };
  }

  private async ensureSystemMetaAccount(userId: string) {
    await this.syncSystemMetaAccounts(userId);
    const metaAccountId = await this.resolveSystemAdAccountId(this.getSystemAccessToken()!);
    const account = await this.prisma.metaAccount.findFirst({
      where: { userId, metaAccountId, isActive: true },
    });
    if (!account) {
      throw new BadRequestException(
        `Configured ad account ${metaAccountId} is not accessible with META_SYSTEM_USER_ACCESS_TOKEN`,
      );
    }
  }

  private async resolveSystemAdAccountId(systemToken: string): Promise<string> {
    const configured = this.config.get('META_AD_ACCOUNT_ID')?.trim()?.replace(/^act_/, '');
    if (configured) return configured;

    const accounts = await this.metaApi.getAdAccounts(systemToken);
    if (accounts.length === 1) {
      return accounts[0].id.replace(/^act_/, '');
    }
    if (accounts.length > 1) {
      throw new BadRequestException(
        `Token has access to ${accounts.length} ad accounts. Set META_AD_ACCOUNT_ID in .env to the one you want to use.`,
      );
    }
    throw new BadRequestException('No ad accounts found for META_SYSTEM_USER_ACCESS_TOKEN');
  }

  async getCtaOptions(userId: string, metaAccountDbId: string) {
    const account = await this.getAccountForUser(userId, metaAccountDbId);
    const token = await this.getAccessToken(account.id);
    return this.metaApi.getAccountCtaOptions(token, account.metaAccountId);
  }

  private async getAccountForUser(userId: string, id: string) {
    if (this.isSystemTokenMode()) {
      await this.ensureSystemMetaAccount(userId);
    }
    const account = await this.prisma.metaAccount.findFirst({
      where: { id, userId, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');
    return account;
  }
}

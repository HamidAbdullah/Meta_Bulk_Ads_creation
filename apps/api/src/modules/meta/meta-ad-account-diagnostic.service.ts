import { Injectable, Logger } from '@nestjs/common';
import { META_LOGIN_REQUIRED_SCOPES } from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from './meta-api.service';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { FacebookTokenStatus } from '@prisma/client';

// ─── Status code reference ────────────────────────────────────────────────────
const ACCOUNT_STATUS_LABELS: Record<number, string> = {
  1: 'ACTIVE',
  2: 'DISABLED',
  3: 'UNSETTLED',
  7: 'PENDING_RISK_REVIEW',
  9: 'IN_GRACE_PERIOD',
  100: 'PENDING_CLOSURE',
  101: 'CLOSED',
  201: 'ANY_ACTIVE',
  202: 'ANY_CLOSED',
};

function statusLabel(code: number | null | undefined): string {
  if (code == null) return 'UNKNOWN (null — Meta omitted field)';
  return ACCOUNT_STATUS_LABELS[code] ?? `UNKNOWN (${code})`;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RawAdAccountEntry {
  id: string;
  normalizedId: string;
  name: string;
  account_status: number | null | undefined;
  statusLabel: string;
  currency?: string;
  timezone?: string;
  source: 'me/adaccounts' | string;
}

export interface BusinessDiagnostic {
  businessId: string;
  businessName: string;
  ownedAdAccounts: RawAdAccountEntry[];
  ownedError?: string;
  clientAdAccounts: RawAdAccountEntry[];
  clientError?: string;
}

export interface AdAccountDiagnosticReport {
  generatedAt: string;
  facebookUserId: string;
  organizationId: string;

  token: {
    isValid: boolean;
    appId: string | null;
    expiresAt: string | null;
    grantedScopes: string[];
    requiredScopes: string[];
    missingScopes: string[];
    inspectError?: string;
  };

  directAdAccounts: RawAdAccountEntry[];
  directAdAccountsError?: string;

  businesses: { id: string; name: string }[];
  businessesError?: string;

  businessDiagnostics: BusinessDiagnostic[];

  mergedBeforeFilter: RawAdAccountEntry[];
  filteredOut: RawAdAccountEntry[];
  keptAfterFilter: RawAdAccountEntry[];

  dbActiveAccounts: {
    id: string;
    metaAccountId: string;
    accountName: string | null;
    isActive: boolean;
    facebookAccountId: string | null;
  }[];

  dbAdAccountRows: {
    id: string;
    metaAdAccountId: string;
    name: string | null;
    accountStatus: number | null;
    statusLabel: string;
    isSelected: boolean;
    currency: string | null;
    timezone: string | null;
  }[];

  analysis: {
    totalFromApi: number;
    filteredOutCount: number;
    savedToDb: number;
    visibleInUi: number;
    issues: string[];
    recommendations: string[];
  };
}

// ─── Raw Graph response shapes ────────────────────────────────────────────────
interface RawAdAccountApiRow {
  id: string;
  name: string;
  account_status?: number;
  currency?: string;
  timezone_name?: string;
}

const REQUIRED_SCOPES = META_LOGIN_REQUIRED_SCOPES;
const EXCLUDED_STATUSES = new Set([100, 101]); // PENDING_CLOSURE, CLOSED

// ─── Service ─────────────────────────────────────────────────────────────────

@Injectable()
export class MetaAdAccountDiagnosticService {
  private readonly logger = new Logger(MetaAdAccountDiagnosticService.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaAppCredentials: MetaAppCredentialsService,
    private encryption: TokenEncryptionService,
  ) {}

  /**
   * Generate a full diagnostic report for the primary Facebook account
   * of the given organization.  Every Graph API response is logged and
   * returned verbatim so you can compare working vs failing accounts.
   */
  async generateReport(organizationId: string, userId: string): Promise<AdAccountDiagnosticReport> {
    const now = new Date().toISOString();

    // ── 1. Resolve Facebook account & access token ────────────────────────────
    const fbAccount = await this.prisma.facebookAccount.findFirst({
      where: { organizationId, isPrimary: true },
    });

    if (!fbAccount) {
      return this.emptyReport(now, '(none)', organizationId, [
        'No primary Facebook account found for this organization.',
        'Solution: sign in with Facebook.',
      ]);
    }

    const facebookUserId = fbAccount.facebookUserId;

    let accessToken: string;
    try {
      accessToken = this.encryption.decrypt(fbAccount.accessTokenEncrypted);
    } catch {
      return this.emptyReport(now, facebookUserId, organizationId, [
        'Could not decrypt stored access token — token may be corrupted.',
        'Solution: reconnect Facebook.',
      ]);
    }

    if (fbAccount.tokenStatus !== FacebookTokenStatus.ACTIVE) {
      return this.emptyReport(now, facebookUserId, organizationId, [
        `Facebook token status is ${fbAccount.tokenStatus} — not ACTIVE.`,
        'Solution: sign in with Facebook again.',
      ]);
    }

    const credentials = await this.metaAppCredentials.resolveForUser(userId);

    // ── 2. Token inspection + /me/permissions ────────────────────────────────
    let tokenInfo: AdAccountDiagnosticReport['token'] = {
      isValid: false,
      appId: null,
      expiresAt: null,
      grantedScopes: [],
      requiredScopes: [...REQUIRED_SCOPES],
      missingScopes: [...REQUIRED_SCOPES],
    };

    // First: get the authoritative granted permissions list
    let grantedFromPermissionsEndpoint: string[] = [];
    try {
      const perms = await this.metaApi.getGrantedPermissions(accessToken, credentials);
      grantedFromPermissionsEndpoint = perms
        .filter((p) => p.status === 'granted')
        .map((p) => p.permission);
      const declined = perms.filter((p) => p.status === 'declined').map((p) => p.permission);
      this.logger.log(
        {
          facebookUserId,
          endpoint: 'GET /me/permissions',
          granted: grantedFromPermissionsEndpoint,
          declined,
          requiredScopes: REQUIRED_SCOPES,
          missingScopes: REQUIRED_SCOPES.filter((s) => !grantedFromPermissionsEndpoint.includes(s)),
        },
        '[Diagnostic] GET /me/permissions result',
      );
    } catch (err) {
      this.logger.warn(
        { facebookUserId, err: (err as Error).message },
        '[Diagnostic] /me/permissions failed',
      );
    }

    // Then: debug_token for token validity + expiry
    try {
      const inspection = await this.metaApi.inspectAccessToken(accessToken, credentials);
      // Prefer /me/permissions for scope list as it is more complete
      const granted =
        grantedFromPermissionsEndpoint.length > 0
          ? grantedFromPermissionsEndpoint
          : (inspection.scopes ?? []);
      tokenInfo = {
        isValid: inspection.isValid,
        appId: inspection.appId ?? null,
        expiresAt: inspection.expiresAt
          ? new Date(inspection.expiresAt * 1000).toISOString()
          : null,
        grantedScopes: granted,
        requiredScopes: [...REQUIRED_SCOPES],
        missingScopes: REQUIRED_SCOPES.filter((s) => !granted.includes(s)),
      };
    } catch (err) {
      tokenInfo.inspectError = (err as Error).message;
      // Still use /me/permissions data if debug_token failed
      if (grantedFromPermissionsEndpoint.length > 0) {
        tokenInfo.grantedScopes = grantedFromPermissionsEndpoint;
        tokenInfo.missingScopes = REQUIRED_SCOPES.filter(
          (s) => !grantedFromPermissionsEndpoint.includes(s),
        );
        tokenInfo.isValid = true; // token worked for /me/permissions
      }
    }

    this.logger.log(
      { facebookUserId, organizationId, tokenInfo },
      '[Diagnostic] Token inspection result',
    );

    // ── 3. /me/adaccounts ─────────────────────────────────────────────────────
    let directAdAccounts: RawAdAccountEntry[] = [];
    let directAdAccountsError: string | undefined;

    try {
      const raw = await this.metaApi.rawGraphGet<{ data: RawAdAccountApiRow[] }>(
        accessToken,
        'me/adaccounts',
        { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
        credentials,
      );
      directAdAccounts = (raw.data ?? []).map((a) => this.toEntry(a, 'me/adaccounts'));
      this.logger.log(
        {
          facebookUserId,
          endpoint: '/me/adaccounts',
          count: directAdAccounts.length,
          accounts: directAdAccounts,
        },
        '[Diagnostic] Raw /me/adaccounts',
      );
    } catch (err) {
      directAdAccountsError = (err as Error).message;
      this.logger.warn(
        { facebookUserId, endpoint: '/me/adaccounts', err: directAdAccountsError },
        '[Diagnostic] /me/adaccounts FAILED',
      );
    }

    // ── 4. /me/businesses → owned + client ───────────────────────────────────
    let businesses: { id: string; name: string }[] = [];
    let businessesError: string | undefined;
    const businessDiagnostics: BusinessDiagnostic[] = [];

    try {
      const bizRaw = await this.metaApi.rawGraphGet<{ data: { id: string; name: string }[] }>(
        accessToken,
        'me/businesses',
        { fields: 'id,name', limit: '500' },
        credentials,
      );
      businesses = bizRaw.data ?? [];
      this.logger.log(
        { facebookUserId, count: businesses.length, businesses },
        '[Diagnostic] Raw /me/businesses',
      );
    } catch (err) {
      businessesError = (err as Error).message;
      this.logger.warn(
        { facebookUserId, err: businessesError },
        '[Diagnostic] /me/businesses FAILED',
      );
    }

    for (const biz of businesses) {
      const bizDiag: BusinessDiagnostic = {
        businessId: biz.id,
        businessName: biz.name,
        ownedAdAccounts: [],
        clientAdAccounts: [],
      };

      // owned_ad_accounts
      try {
        const ownedRaw = await this.metaApi.rawGraphGet<{ data: RawAdAccountApiRow[] }>(
          accessToken,
          `${biz.id}/owned_ad_accounts`,
          { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
          credentials,
        );
        bizDiag.ownedAdAccounts = (ownedRaw.data ?? []).map((a) =>
          this.toEntry(a, `business:${biz.id}/owned`),
        );
        this.logger.log(
          {
            facebookUserId,
            businessId: biz.id,
            businessName: biz.name,
            endpoint: `${biz.id}/owned_ad_accounts`,
            count: bizDiag.ownedAdAccounts.length,
            accounts: bizDiag.ownedAdAccounts,
          },
          '[Diagnostic] Raw owned_ad_accounts',
        );
      } catch (err) {
        bizDiag.ownedError = (err as Error).message;
        this.logger.warn(
          { facebookUserId, businessId: biz.id, err: bizDiag.ownedError },
          '[Diagnostic] owned_ad_accounts FAILED',
        );
      }

      // client_ad_accounts
      try {
        const clientRaw = await this.metaApi.rawGraphGet<{ data: RawAdAccountApiRow[] }>(
          accessToken,
          `${biz.id}/client_ad_accounts`,
          { fields: 'id,name,account_status,currency,timezone_name', limit: '500' },
          credentials,
        );
        bizDiag.clientAdAccounts = (clientRaw.data ?? []).map((a) =>
          this.toEntry(a, `business:${biz.id}/client`),
        );
        this.logger.log(
          {
            facebookUserId,
            businessId: biz.id,
            businessName: biz.name,
            endpoint: `${biz.id}/client_ad_accounts`,
            count: bizDiag.clientAdAccounts.length,
            accounts: bizDiag.clientAdAccounts,
          },
          '[Diagnostic] Raw client_ad_accounts',
        );
      } catch (err) {
        bizDiag.clientError = (err as Error).message;
        this.logger.warn(
          { facebookUserId, businessId: biz.id, err: bizDiag.clientError },
          '[Diagnostic] client_ad_accounts FAILED',
        );
      }

      businessDiagnostics.push(bizDiag);
    }

    // ── 5. Merge & deduplicate ────────────────────────────────────────────────
    const allBizAccounts = businessDiagnostics.flatMap((b) => [
      ...b.ownedAdAccounts,
      ...b.clientAdAccounts,
    ]);

    const seen = new Set<string>();
    const mergedBeforeFilter: RawAdAccountEntry[] = [];
    for (const acct of [...directAdAccounts, ...allBizAccounts]) {
      if (!seen.has(acct.normalizedId)) {
        seen.add(acct.normalizedId);
        mergedBeforeFilter.push(acct);
      }
    }

    const filteredOut = mergedBeforeFilter.filter(
      (a) => a.account_status != null && EXCLUDED_STATUSES.has(a.account_status),
    );
    const keptAfterFilter = mergedBeforeFilter.filter(
      (a) => a.account_status == null || !EXCLUDED_STATUSES.has(a.account_status),
    );

    this.logger.log(
      {
        facebookUserId,
        organizationId,
        directCount: directAdAccounts.length,
        businessAdAccountCount: allBizAccounts.length,
        mergedTotal: mergedBeforeFilter.length,
        filteredOutCount: filteredOut.length,
        keptCount: keptAfterFilter.length,
      },
      '[Diagnostic] Merge & filter summary',
    );

    // ── 6. Database state ─────────────────────────────────────────────────────
    const dbActiveAccounts = await this.prisma.metaAccount.findMany({
      where: { organizationId, isActive: true },
      select: {
        id: true,
        metaAccountId: true,
        accountName: true,
        isActive: true,
        facebookAccountId: true,
      },
    });

    const rawDbAdRows = await this.prisma.metaAdAccount.findMany({
      where: { facebookAccountId: fbAccount.id },
      select: {
        id: true,
        metaAdAccountId: true,
        name: true,
        accountStatus: true,
        isSelected: true,
        currency: true,
        timezone: true,
      },
    });

    const dbAdAccountRows = rawDbAdRows.map((r) => ({
      ...r,
      statusLabel: statusLabel(r.accountStatus),
    }));

    this.logger.log(
      {
        facebookUserId,
        organizationId,
        dbActiveCount: dbActiveAccounts.length,
        dbAdRowCount: dbAdAccountRows.length,
        dbActiveAccounts,
        dbAdAccountRows,
      },
      '[Diagnostic] Database state',
    );

    // ── 7. Analysis ───────────────────────────────────────────────────────────
    const issues: string[] = [];
    const recommendations: string[] = [];

    if (!tokenInfo.isValid && !tokenInfo.inspectError) {
      issues.push('Token is marked INVALID by Graph API /debug_token.');
      recommendations.push('Reconnect Facebook — Meta rejected the stored token.');
    }
    if (tokenInfo.missingScopes.length > 0) {
      issues.push(`Missing required OAuth scopes: ${tokenInfo.missingScopes.join(', ')}.`);
      recommendations.push(
        `Reconnect Facebook and approve all requested permissions. Missing: ${tokenInfo.missingScopes.join(', ')}.`,
      );
    }
    if (directAdAccountsError) {
      issues.push(`/me/adaccounts error: ${directAdAccountsError}`);
    }
    if (businessesError) {
      issues.push(`/me/businesses error: ${businessesError}`);
      recommendations.push('Ensure business_management scope is granted.');
    }
    for (const biz of businessDiagnostics) {
      if (biz.ownedError) {
        issues.push(
          `Business ${biz.businessName} (${biz.businessId}) → owned_ad_accounts error: ${biz.ownedError}`,
        );
      }
      if (biz.clientError) {
        issues.push(
          `Business ${biz.businessName} (${biz.businessId}) → client_ad_accounts error: ${biz.clientError}`,
        );
      }
    }
    if (filteredOut.length > 0) {
      issues.push(
        `${filteredOut.length} account(s) excluded because status is CLOSED (101) or PENDING_CLOSURE (100): ` +
          filteredOut.map((a) => `${a.name} [${a.id}] status=${a.account_status}`).join(', '),
      );
    }
    if (mergedBeforeFilter.length === 0) {
      issues.push('Meta returned ZERO ad accounts across all endpoints (/me/adaccounts, owned, client).');
      if (tokenInfo.missingScopes.includes('ads_read')) {
        recommendations.push('Grant ads_read scope — this is required to list ad accounts via /me/adaccounts.');
      } else {
        recommendations.push(
          'Check Meta Business Manager: confirm this Facebook user has ad account access assigned. ' +
            'If the user only has access via Business Manager, ensure business_management scope is granted.',
        );
      }
    }
    if (keptAfterFilter.length > 0 && dbActiveAccounts.length === 0) {
      issues.push(
        `${keptAfterFilter.length} account(s) exist in Meta API but none are active in the database — sync may not have completed.`,
      );
      recommendations.push('Click "Refresh Assets" to re-sync from Meta to the database.');
    }
    if (issues.length === 0) {
      recommendations.push(
        `All ${keptAfterFilter.length} accessible ad account(s) are synced and ${dbActiveAccounts.length} are active in the database.`,
      );
    }

    // ── 8. Print full report summary to server log ────────────────────────────
    this.logger.log(
      {
        '═══ DIAGNOSTIC REPORT ═══': true,
        facebookUserId,
        organizationId,
        tokenValid: tokenInfo.isValid,
        grantedScopes: tokenInfo.grantedScopes,
        missingScopes: tokenInfo.missingScopes,
        businessesFound: businesses.length,
        directAdAccounts: directAdAccounts.length,
        totalMerged: mergedBeforeFilter.length,
        filteredOut: filteredOut.length,
        keptAfterFilter: keptAfterFilter.length,
        dbActiveAccounts: dbActiveAccounts.length,
        issues,
        recommendations,
      },
      '[Diagnostic] ═══ REPORT SUMMARY ═══',
    );

    return {
      generatedAt: now,
      facebookUserId,
      organizationId,
      token: tokenInfo,
      directAdAccounts,
      directAdAccountsError,
      businesses,
      businessesError,
      businessDiagnostics,
      mergedBeforeFilter,
      filteredOut,
      keptAfterFilter,
      dbActiveAccounts,
      dbAdAccountRows,
      analysis: {
        totalFromApi: mergedBeforeFilter.length,
        filteredOutCount: filteredOut.length,
        savedToDb: dbActiveAccounts.length,
        visibleInUi: dbActiveAccounts.length,
        issues,
        recommendations,
      },
    };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private toEntry(a: RawAdAccountApiRow, source: string): RawAdAccountEntry {
    return {
      id: a.id,
      normalizedId: a.id.replace(/^act_/, ''),
      name: a.name,
      account_status: a.account_status,
      statusLabel: statusLabel(a.account_status),
      currency: a.currency,
      timezone: a.timezone_name,
      source,
    };
  }

  private emptyReport(
    generatedAt: string,
    facebookUserId: string,
    organizationId: string,
    issues: string[],
  ): AdAccountDiagnosticReport {
    return {
      generatedAt,
      facebookUserId,
      organizationId,
      token: {
        isValid: false,
        appId: null,
        expiresAt: null,
        grantedScopes: [],
        requiredScopes: [...REQUIRED_SCOPES],
        missingScopes: [...REQUIRED_SCOPES],
      },
      directAdAccounts: [],
      businesses: [],
      businessDiagnostics: [],
      mergedBeforeFilter: [],
      filteredOut: [],
      keptAfterFilter: [],
      dbActiveAccounts: [],
      dbAdAccountRows: [],
      analysis: {
        totalFromApi: 0,
        filteredOutCount: 0,
        savedToDb: 0,
        visibleInUi: 0,
        issues,
        recommendations: ['Resolve the issues above, then click Refresh Assets.'],
      },
    };
  }
}

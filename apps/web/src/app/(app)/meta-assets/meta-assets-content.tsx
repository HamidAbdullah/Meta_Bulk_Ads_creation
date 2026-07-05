'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  LayoutGrid,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { api } from '@/lib/api';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { isMetaAccountDbId } from '@/lib/meta-account-id';
import { META_LOGIN_REQUIRED_SCOPES } from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdAccountSelector } from '@/components/meta/ad-account-selector';
import { FacebookConnectionCard } from '@/components/meta/facebook-connection-card';
import { ManualTokenConnect } from '@/components/meta/manual-token-connect';
import {
  MetaSyncProgress,
  buildSyncStepsFromResult,
} from '@/components/meta/meta-sync-progress';

// ─── Diagnostic types ─────────────────────────────────────────────────────────
interface DiagnosticToken {
  isValid: boolean;
  appId: string | null;
  expiresAt: string | null;
  grantedScopes: string[];
  requiredScopes: string[];
  missingScopes: string[];
  inspectError?: string;
}
interface DiagnosticAdAccountEntry {
  id: string;
  normalizedId: string;
  name: string;
  account_status: number | null;
  statusLabel: string;
  currency?: string;
  source: string;
}
interface DiagnosticBusiness {
  businessId: string;
  businessName: string;
  ownedAdAccounts: DiagnosticAdAccountEntry[];
  ownedError?: string;
  clientAdAccounts: DiagnosticAdAccountEntry[];
  clientError?: string;
}
interface DiagnosticDbAccount {
  id: string;
  metaAccountId: string;
  accountName: string | null;
  isActive: boolean;
}
interface DiagnosticReport {
  generatedAt: string;
  facebookUserId: string;
  organizationId: string;
  token: DiagnosticToken;
  directAdAccounts: DiagnosticAdAccountEntry[];
  directAdAccountsError?: string;
  businesses: { id: string; name: string }[];
  businessesError?: string;
  businessDiagnostics: DiagnosticBusiness[];
  mergedBeforeFilter: DiagnosticAdAccountEntry[];
  filteredOut: DiagnosticAdAccountEntry[];
  keptAfterFilter: DiagnosticAdAccountEntry[];
  dbActiveAccounts: DiagnosticDbAccount[];
  dbAdAccountRows: DiagnosticDbAccount[];
  analysis: {
    totalFromApi: number;
    filteredOutCount: number;
    savedToDb: number;
    visibleInUi: number;
    issues: string[];
    recommendations: string[];
  };
}

const REQUIRED_SCOPES: string[] = [...META_LOGIN_REQUIRED_SCOPES];

// ─── Scope badge ──────────────────────────────────────────────────────────────
function ScopeBadge({ scope, granted }: { scope: string; granted: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-mono font-medium ${
        granted
          ? 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-300'
          : 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300'
      }`}
    >
      {granted
        ? <CheckCircle2 className="h-3 w-3 shrink-0" />
        : <XCircle className="h-3 w-3 shrink-0" />}
      {scope}
    </span>
  );
}

// ─── Endpoint row (expandable) ────────────────────────────────────────────────
function EndpointRow({
  endpoint,
  label,
  count,
  error,
  accounts,
}: {
  endpoint: string;
  label?: string;
  count: number;
  error?: string;
  accounts: DiagnosticAdAccountEntry[];
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="px-3 py-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <span className="text-foreground truncate block">{endpoint}</span>
          {label && <span className="text-muted-foreground text-[10px]">{label}</span>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {error ? (
            <span className="text-red-600 dark:text-red-400 text-xs">ERROR</span>
          ) : (
            <span className={`text-xs ${count > 0 ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {count} account{count !== 1 ? 's' : ''}
            </span>
          )}
          {(accounts.length > 0 || error) && (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>
      {expanded && (
        <div className="mt-2 space-y-1 pl-2 border-l-2 border-muted">
          {error && <p className="text-red-600 dark:text-red-400 text-[10px] break-all">{error}</p>}
          {accounts.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-[10px]">
              <span className="text-muted-foreground font-mono">act_{a.normalizedId}</span>
              <span className="text-foreground">{a.name}</span>
              <span className="text-muted-foreground">({a.statusLabel})</span>
              {a.currency && <span className="text-muted-foreground">{a.currency}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Diagnostic panel ─────────────────────────────────────────────────────────
function DiagnosticPanel({ authToken }: { authToken: string | null }) {
  const [open, setOpen] = useState(false);

  const { data: report, isFetching, refetch } = useQuery({
    queryKey: ['meta-diagnostic-ad-accounts'],
    queryFn: () => api.get<DiagnosticReport>('/meta/diagnostic/ad-accounts', authToken),
    enabled: false,
  });

  const run = () => {
    setOpen(true);
    void refetch();
  };

  return (
    <Card className="border-border/60">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardList className="h-4 w-4" />
            Permission &amp; ad account diagnostic
          </CardTitle>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={run} disabled={isFetching}>
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isFetching ? 'animate-spin' : ''}`} />
              {isFetching ? 'Running…' : 'Run diagnostic'}
            </Button>
            {report && (
              <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
                {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </Button>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Calls GET /me/permissions, /me/adaccounts, /me/businesses, owned_ad_accounts, and
          client_ad_accounts. Full results also printed to server logs for comparison.
        </p>
      </CardHeader>

      {report && open && (
        <CardContent className="space-y-5 text-sm">
          {/* Meta info */}
          <div className="grid grid-cols-2 gap-2 text-xs font-mono border rounded-md p-3 bg-muted/20">
            <span className="text-muted-foreground">Facebook User ID</span>
            <span className="text-foreground font-medium">{report.facebookUserId}</span>
            <span className="text-muted-foreground">Organization</span>
            <span className="text-foreground">{report.organizationId}</span>
            <span className="text-muted-foreground">Generated</span>
            <span className="text-foreground">{new Date(report.generatedAt).toLocaleTimeString()}</span>
            <span className="text-muted-foreground">Token valid</span>
            <span className={report.token.isValid ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}>
              {report.token.isValid ? '✓ Yes' : '✗ No'}
              {report.token.inspectError && ` — ${report.token.inspectError}`}
            </span>
            {report.token.expiresAt && (
              <>
                <span className="text-muted-foreground">Token expires</span>
                <span className="text-foreground">{new Date(report.token.expiresAt).toLocaleString()}</span>
              </>
            )}
          </div>

          {/* Permissions */}
          <div>
            <p className="font-semibold mb-2 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" />
              GET /me/permissions — required scopes
            </p>
            <div className="flex flex-wrap gap-1.5">
              {REQUIRED_SCOPES.map((scope) => (
                <ScopeBadge
                  key={scope}
                  scope={scope}
                  granted={report.token.grantedScopes.includes(scope)}
                />
              ))}
              {report.token.grantedScopes
                .filter((s) => !REQUIRED_SCOPES.includes(s))
                .map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center rounded px-2 py-0.5 text-xs font-mono bg-muted text-muted-foreground"
                  >
                    {s}
                  </span>
                ))}
            </div>
            {report.token.missingScopes.length > 0 && (
              <p className="mt-2 text-xs text-red-700 dark:text-red-400 flex items-center gap-1">
                <XCircle className="h-3.5 w-3.5 shrink-0" />
                Missing: {report.token.missingScopes.join(', ')}
              </p>
            )}
          </div>

          {/* Graph API responses */}
          <div>
            <p className="font-semibold mb-2">Graph API responses per endpoint</p>
            <div className="text-xs font-mono border rounded-md divide-y">
              <EndpointRow
                endpoint="GET /me/adaccounts"
                count={report.directAdAccounts.length}
                error={report.directAdAccountsError}
                accounts={report.directAdAccounts}
              />
              {report.businessDiagnostics.map((biz) => (
                <div key={biz.businessId}>
                  <EndpointRow
                    endpoint={`GET /${biz.businessId}/owned_ad_accounts`}
                    label={`BM: ${biz.businessName}`}
                    count={biz.ownedAdAccounts.length}
                    error={biz.ownedError}
                    accounts={biz.ownedAdAccounts}
                  />
                  <EndpointRow
                    endpoint={`GET /${biz.businessId}/client_ad_accounts`}
                    label={`BM: ${biz.businessName}`}
                    count={biz.clientAdAccounts.length}
                    error={biz.clientError}
                    accounts={biz.clientAdAccounts}
                  />
                </div>
              ))}
              {report.businesses.length === 0 && !report.businessesError && (
                <p className="px-3 py-2 text-muted-foreground">No Business Managers on this account</p>
              )}
              {report.businessesError && (
                <p className="px-3 py-2 text-red-600 dark:text-red-400">
                  /me/businesses failed: {report.businessesError}
                </p>
              )}
            </div>
          </div>

          {/* Summary stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'Total from API', value: report.analysis.totalFromApi, cls: 'bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300' },
              { label: 'Filtered (closed)', value: report.analysis.filteredOutCount, cls: 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300' },
              { label: 'Saved to DB', value: report.analysis.savedToDb, cls: 'bg-green-50 dark:bg-green-950/30 text-green-800 dark:text-green-300' },
              { label: 'Visible in UI', value: report.analysis.visibleInUi, cls: 'bg-purple-50 dark:bg-purple-950/30 text-purple-800 dark:text-purple-300' },
            ].map((s) => (
              <div key={s.label} className={`rounded-lg p-3 text-center ${s.cls}`}>
                <p className="text-2xl font-bold">{s.value}</p>
                <p className="text-xs mt-0.5 opacity-80">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Issues */}
          {report.analysis.issues.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20 p-4">
              <p className="font-semibold text-red-900 dark:text-red-200 flex items-center gap-2 mb-2">
                <XCircle className="h-4 w-4" />
                Issues ({report.analysis.issues.length})
              </p>
              <ul className="space-y-1">
                {report.analysis.issues.map((issue, i) => (
                  <li key={i} className="text-xs text-red-800 dark:text-red-300 flex gap-2">
                    <span className="shrink-0 mt-0.5">•</span>
                    <span>{issue}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Recommendations */}
          {report.analysis.recommendations.length > 0 && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-900/40 dark:bg-blue-950/20 p-4">
              <p className="font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-2 mb-2">
                <AlertTriangle className="h-4 w-4" />
                Recommendations
              </p>
              <ul className="space-y-1">
                {report.analysis.recommendations.map((rec, i) => (
                  <li key={i} className="text-xs text-blue-800 dark:text-blue-300 flex gap-2">
                    <span className="shrink-0 mt-0.5">→</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* DB state */}
          <div>
            <p className="font-semibold mb-2">Database — active MetaAccount rows</p>
            {report.dbActiveAccounts.length === 0 ? (
              <p className="text-xs text-muted-foreground border rounded-md px-3 py-2">
                No active meta_accounts rows for this organization.
              </p>
            ) : (
              <ul className="space-y-1">
                {report.dbActiveAccounts.map((a) => (
                  <li
                    key={a.id}
                    className="text-xs font-mono border rounded-md px-3 py-1.5 flex gap-3"
                  >
                    <span className="text-muted-foreground shrink-0">act_{a.metaAccountId}</span>
                    <span className="text-foreground">{a.accountName ?? '(unnamed)'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function MetaAssetsContent() {
  const authToken = useAuthStore((s) => s.accessToken);
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const welcome = searchParams.get('welcome') === '1';
  const [syncSteps, setSyncSteps] = useState<ReturnType<typeof buildSyncStepsFromResult>>();
  const [syncUserMessage, setSyncUserMessage] = useState<{
    code: string;
    title: string;
    message: string;
    fix?: string;
  } | undefined>();

  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ['meta-status'],
    queryFn: () =>
      api.get<{ connection?: { facebook?: { needsReconnect?: boolean } } }>(
        '/meta/status',
        authToken,
      ),
    enabled: Boolean(authToken),
  });

  const { data: fbAccounts = [], isLoading: fbLoading } = useQuery({
    queryKey: ['meta-facebook-accounts'],
    queryFn: () =>
      api.get<
        Array<{
          id: string;
          facebookUserId: string;
          name: string | null;
          email: string | null;
          pictureUrl: string | null;
          tokenStatus: string;
          isPrimary: boolean;
          lastSyncedAt: string | null;
        }>
      >('/meta/facebook-accounts', authToken),
    enabled: Boolean(authToken),
  });

  const { data: accounts = [], isLoading: accountsLoading } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () =>
      api.get<
        Array<{
          id: string;
          accountName: string | null;
          metaAccountId: string;
          isSelected?: boolean;
        }>
      >('/meta/accounts', authToken),
    enabled: Boolean(authToken),
    staleTime: 0,
  });

  const selectedAccount =
    accounts.find((a) => a.isSelected) ?? accounts[0] ?? null;
  const selectedAccountId =
    selectedAccount && isMetaAccountDbId(selectedAccount.id) ? selectedAccount.id : null;

  const {
    data: pages = [],
    isLoading: pagesLoading,
    isFetching: pagesFetching,
  } = useQuery({
    queryKey: queryKeys.metaPages(selectedAccountId),
    queryFn: () =>
      api.get<Array<{ id: string; pageId: string; name: string | null; isSelected: boolean }>>(
        withMetaAccountParam('/meta/pages', selectedAccountId),
        authToken,
      ),
    enabled: Boolean(authToken && selectedAccountId),
    staleTime: 0,
  });

  const {
    data: instagram = [],
    isLoading: instagramLoading,
    isFetching: instagramFetching,
  } = useQuery({
    queryKey: queryKeys.metaInstagram(selectedAccountId),
    queryFn: () =>
      api.get<
        Array<{ id: string; instagramId: string; username: string | null; isSelected: boolean }>
      >(withMetaAccountParam('/meta/instagram', selectedAccountId), authToken),
    enabled: Boolean(authToken && selectedAccountId),
    staleTime: 0,
  });

  useEffect(() => {
    if (!selectedAccount) return;
    console.log('[Assets]', {
      account: selectedAccount.accountName ?? selectedAccount.metaAccountId,
      metaAccountId: selectedAccountId,
      pagesLoaded: pages.length,
      instagramLoaded: instagram.length,
      pagesFetching,
      instagramFetching,
    });
  }, [
    selectedAccount,
    selectedAccountId,
    pages.length,
    instagram.length,
    pagesFetching,
    instagramFetching,
  ]);

  const selectAsset = useMutation({
    mutationFn: (payload: { pageId?: string; instagramId?: string }) => {
      if (!selectedAccountId) {
        return Promise.reject(new Error('Select an ad account first'));
      }
      return api.post(
        '/meta/select-account',
        { metaAccountId: selectedAccountId, ...payload },
        authToken,
      );
    },
    onSuccess: () => {
      if (selectedAccountId) {
        qc.invalidateQueries({ queryKey: queryKeys.metaPages(selectedAccountId) });
        qc.invalidateQueries({ queryKey: queryKeys.metaInstagram(selectedAccountId) });
      }
      qc.invalidateQueries({ queryKey: ['meta-validate-launch-assets'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Selection failed'),
  });

  const { data: businesses = [] } = useQuery({
    queryKey: ['meta-businesses'],
    queryFn: () =>
      api.get<Array<{ id: string; businessId: string; name: string | null }>>(
        '/meta/businesses',
        authToken,
      ),
    enabled: Boolean(authToken),
  });

  const syncAssets = useMutation({
    mutationFn: () =>
      api.post<{
        adAccountCount: number;
        pageCount: number;
        instagramCount: number;
        businessCount: number;
        warnings: string[];
        userMessage?: { code: string; title: string; message: string; fix?: string };
      }>('/meta/sync-assets', undefined, authToken),
    onMutate: () => {
      setSyncSteps(undefined);
      setSyncUserMessage(undefined);
    },
    onSuccess: (result) => {
      setSyncSteps(buildSyncStepsFromResult(result));
      setSyncUserMessage(result.userMessage);
      if (result.warnings?.length) {
        toast.warning(result.warnings[0]);
      } else {
        toast.success(`Synced ${result.adAccountCount} ad account(s)`);
      }
      qc.invalidateQueries();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Sync failed'),
  });

  const primaryFb = fbAccounts.find((a) => a.isPrimary) ?? fbAccounts[0];

  useEffect(() => {
    if (primaryFb) {
      useAuthStore.getState().setFacebook({
        id: primaryFb.id,
        name: primaryFb.name,
        email: primaryFb.email,
        pictureUrl: primaryFb.pictureUrl,
      });
    }
  }, [primaryFb?.id, primaryFb?.name, primaryFb?.email, primaryFb?.pictureUrl]);

  return (
    <div className="space-y-8 max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Meta assets</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage Facebook connection, ad accounts, pages, and Instagram.
          </p>
        </div>
        <Button
          onClick={() => syncAssets.mutate()}
          disabled={syncAssets.isPending || !primaryFb}
          className="bg-[#1877F2] hover:bg-[#166fe0]"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${syncAssets.isPending ? 'animate-spin' : ''}`} />
          Refresh assets
        </Button>
      </div>

      {welcome && (
        <p className="text-sm text-muted-foreground rounded-lg border bg-muted/30 px-4 py-3">
          Welcome! Select an ad account below, then create campaigns or start a bulk upload.
        </p>
      )}

      {(syncAssets.isPending || syncSteps) && (
        <MetaSyncProgress active={syncAssets.isPending} completedSteps={syncSteps} />
      )}

      <Tabs defaultValue="facebook" className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-5">
          <TabsTrigger value="facebook">Facebook</TabsTrigger>
          <TabsTrigger value="token">Access token</TabsTrigger>
          <TabsTrigger value="accounts">Ad accounts</TabsTrigger>
          <TabsTrigger value="assets">Pages &amp; IG</TabsTrigger>
          <TabsTrigger value="diagnostic">Diagnostic</TabsTrigger>
        </TabsList>

        {/* ── Facebook ── */}
        <TabsContent value="facebook" className="space-y-4">
          {fbLoading || statusLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : primaryFb ? (
            <FacebookConnectionCard connection={primaryFb} />
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                <div className="h-8 w-8 mx-auto mb-3 rounded-full bg-[#1877F2] flex items-center justify-center text-white font-bold text-sm">f</div>
                No Facebook account connected. Sign in with Facebook from the login page.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ── Access token ── */}
        <TabsContent value="token">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Connect with access token</CardTitle>
              <p className="text-sm text-muted-foreground font-normal">
                For agencies and power users — paste a User access token from Graph API Explorer.
              </p>
            </CardHeader>
            <CardContent>
              <ManualTokenConnect
                authToken={authToken}
                onMessage={(msg, isError) => (isError ? toast.error(msg) : toast.success(msg))}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Ad accounts ── */}
        <TabsContent value="accounts">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                Ad accounts
              </CardTitle>
            </CardHeader>
            <CardContent>
              {accountsLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <AdAccountSelector
                  accounts={accounts}
                  userMessage={syncUserMessage}
                  onSelected={() => toast.success('Ad account selected')}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Pages & IG ── */}
        <TabsContent value="assets" className="space-y-4">
          {!selectedAccount ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                Select an ad account on the Ad accounts tab to load Pages and Instagram for that
                account.
              </CardContent>
            </Card>
          ) : (
            <>
              <p className="text-xs text-muted-foreground rounded-lg border bg-muted/30 px-3 py-2">
                Showing assets assigned to{' '}
                <span className="font-medium text-foreground">
                  {selectedAccount.accountName ?? `act_${selectedAccount.metaAccountId}`}
                </span>{' '}
                via Meta promote_pages and instagram_accounts.
              </p>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4" />
                    Facebook Pages
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {pagesLoading || pagesFetching ? (
                    <Skeleton className="h-24 w-full" />
                  ) : pages.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No Pages assigned to this ad account.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {pages.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            disabled={selectAsset.isPending}
                            onClick={() => selectAsset.mutate({ pageId: p.id })}
                            className={`w-full flex justify-between items-center text-sm border rounded-lg px-3 py-2 text-left transition-colors ${
                              p.isSelected
                                ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                : 'hover:bg-muted/50'
                            }`}
                          >
                            <span>{p.name ?? p.pageId}</span>
                            {p.isSelected && (
                              <span className="text-xs text-[#1877F2] font-medium">Selected</span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <div className="h-4 w-4 rounded-sm bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600" />
                    Instagram accounts
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {instagramLoading || instagramFetching ? (
                    <Skeleton className="h-24 w-full" />
                  ) : instagram.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No Instagram accounts assigned to this ad account.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {instagram.map((ig) => (
                        <li key={ig.id}>
                          <button
                            type="button"
                            disabled={selectAsset.isPending}
                            onClick={() => selectAsset.mutate({ instagramId: ig.id })}
                            className={`w-full flex justify-between items-center text-sm border rounded-lg px-3 py-2 text-left transition-colors ${
                              ig.isSelected
                                ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                : 'hover:bg-muted/50'
                            }`}
                          >
                            <span>@{ig.username ?? ig.instagramId}</span>
                            {ig.isSelected && (
                              <span className="text-xs text-[#1877F2] font-medium">Selected</span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Briefcase className="h-4 w-4" />
                Business Managers
              </CardTitle>
            </CardHeader>
            <CardContent>
              {businesses.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No Business Managers synced. Click Refresh assets after connecting Facebook.
                </p>
              ) : (
                <ul className="space-y-2">
                  {businesses.map((b) => (
                    <li key={b.id} className="text-sm border rounded-lg px-3 py-2">
                      {b.name ?? b.businessId}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Diagnostic ── */}
        <TabsContent value="diagnostic" className="space-y-4">
          <DiagnosticPanel authToken={authToken} />
        </TabsContent>
      </Tabs>

      {status?.connection?.facebook?.needsReconnect && (
        <p className="text-sm text-amber-700 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 rounded-lg px-4 py-3">
          Your Facebook authorization may have expired. Use Switch Facebook account to reconnect.
        </p>
      )}
    </div>
  );
}

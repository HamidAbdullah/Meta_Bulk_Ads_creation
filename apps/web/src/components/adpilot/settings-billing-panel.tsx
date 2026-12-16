'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  CREDIT_COSTS,
  PLAN_ENTITLEMENTS,
  type BillingPlanSummary,
  type CreditSummaryResponse,
  type CreditTransactionView,
  type OrganizationSubscriptionSummary,
  type PaidBillingPlanId,
} from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { api } from '@/lib/api';
import { formatCredits, useInvalidateCredits, creditsQueryKey } from '@/hooks/use-credits';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CreditCostBadge } from '@/components/credits/credit-cost-badge';
import { cn } from '@/lib/utils';

type PlansResponse = {
  plans: BillingPlanSummary[];
  polarConfigured: boolean;
  polarSyncError: string | null;
};

type HistoryResponse = {
  total: number;
  page: number;
  limit: number;
  items: CreditTransactionView[];
};

function formatPlanPrice(plan: BillingPlanSummary) {
  if (plan.price <= 0) return '$0';
  const amount = plan.priceCents != null ? plan.priceCents / 100 : plan.price;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: plan.currency || 'USD',
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `$${amount}`;
  }
}

function rangeForFilter(
  filter: 'today' | 'week' | 'month' | 'custom' | 'all',
  customFrom?: string,
  customTo?: string,
) {
  const now = new Date();
  if (filter === 'all') return {};
  if (filter === 'custom') {
    const range: { from?: string; to?: string } = {};
    if (customFrom) range.from = new Date(`${customFrom}T00:00:00`).toISOString();
    if (customTo) range.to = new Date(`${customTo}T23:59:59`).toISOString();
    return range;
  }
  if (filter === 'today') {
    const from = new Date(now);
    from.setHours(0, 0, 0, 0);
    return { from: from.toISOString() };
  }
  if (filter === 'week') {
    const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString() };
  }
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { from: from.toISOString() };
}

function MiniBars({
  points,
  valueKey,
}: {
  points: Array<{ date: string; used: number; granted: number; refunded: number }>;
  valueKey: 'used' | 'granted' | 'refunded';
}) {
  const max = Math.max(1, ...points.map((p) => p[valueKey]));
  return (
    <div className="flex items-end gap-0.5 h-24">
      {points.slice(-14).map((p) => (
        <div
          key={p.date}
          title={`${p.date}: ${p[valueKey]}`}
          className="flex-1 min-w-0 rounded-t bg-[#1877F2]/70 dark:bg-[#4d9fff]/60"
          style={{ height: `${Math.max(4, (p[valueKey] / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export function SettingsBillingPanel() {
  const token = useAuthStore((s) => s.accessToken);
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const invalidateCredits = useInvalidateCredits();
  const confirmedCheckout = useRef(false);
  const [historyFilter, setHistoryFilter] = useState<'today' | 'week' | 'month' | 'custom' | 'all'>(
    'month',
  );
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const plans = useQuery({
    queryKey: ['billing-plans'],
    queryFn: async () => {
      const payload = await api.get<PlansResponse | BillingPlanSummary[]>(
        '/billing/plans',
        token ?? undefined,
      );
      if (Array.isArray(payload)) {
        return { plans: payload, polarConfigured: true, polarSyncError: null };
      }
      return payload;
    },
  });

  const subscription = useQuery({
    queryKey: ['billing-subscription'],
    enabled: Boolean(token),
    queryFn: () => api.get<OrganizationSubscriptionSummary>('/billing/subscription', token!),
  });

  const summary = useQuery({
    queryKey: creditsQueryKey,
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: () => api.get<CreditSummaryResponse>('/billing/credits/summary', token!),
  });

  const historyRange = useMemo(
    () => rangeForFilter(historyFilter, customFrom, customTo),
    [historyFilter, customFrom, customTo],
  );
  const history = useQuery({
    queryKey: ['billing-credits-history', historyFilter, customFrom, customTo],
    enabled: Boolean(token) && (historyFilter !== 'custom' || Boolean(customFrom || customTo)),
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '50' });
      if (historyRange.from) qs.set('from', historyRange.from);
      if (historyRange.to) qs.set('to', historyRange.to);
      return api.get<HistoryResponse>(`/billing/credits/history?${qs}`, token!);
    },
  });

  const confirmCheckout = useMutation({
    mutationFn: () => api.post<OrganizationSubscriptionSummary>('/billing/confirm-checkout', {}, token!),
    onSuccess: (data) => {
      queryClient.setQueryData(['billing-subscription'], data);
      invalidateCredits();
      toast.success(`Plan updated: ${data.plan}`);
      const url = new URL(window.location.href);
      url.searchParams.delete('checkout');
      url.searchParams.delete('customer_session_token');
      window.history.replaceState({}, '', url.toString());
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    if (!token || confirmedCheckout.current) return;
    if (searchParams.get('checkout') !== 'success') return;
    confirmedCheckout.current = true;
    confirmCheckout.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, searchParams]);

  const checkout = useMutation({
    mutationFn: (planId: PaidBillingPlanId) =>
      api.post<{ url: string }>('/billing/checkout', { planId }, token!),
    onSuccess: (data) => {
      window.location.href = data.url;
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const portal = useMutation({
    mutationFn: () => api.post<{ url: string }>('/billing/portal', {}, token!),
    onSuccess: (data) => {
      window.location.href = data.url;
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const topup = useMutation({
    mutationFn: () => api.post('/billing/topups', {}, token!),
    onError: (e: Error) => toast.message(e.message || 'Top-ups coming soon'),
  });

  const currentPlan = subscription.data?.plan ?? summary.data?.plan ?? 'free';
  const credits = summary.data ?? subscription.data?.credits;
  const hasPaidSubscription =
    currentPlan !== 'free' &&
    (subscription.data?.status === 'active' ||
      subscription.data?.status === 'trialing' ||
      subscription.data?.status === 'past_due');
  const planCards = plans.data?.plans ?? [];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Available', value: credits?.available },
          { label: 'Reserved', value: credits?.reserved },
          { label: 'Used this month', value: credits?.usedThisPeriod },
          { label: 'Monthly grant', value: credits?.monthlyGrant },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardHeader className="pb-2">
              <CardDescription>{kpi.label}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {summary.isLoading ? '—' : formatCredits(kpi.value)}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Current plan</CardTitle>
          <CardDescription>
            Credits are the platform currency. Image ads cost {CREDIT_COSTS.imageAd}, video{' '}
            {CREDIT_COSTS.videoAd}, carousel {CREDIT_COSTS.carouselAd}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border px-4 py-3">
            <div>
              <p className="font-medium capitalize">{currentPlan} plan</p>
              <p className="text-xs text-muted-foreground mt-1">
                Status: {subscription.data?.status ?? '—'}
                {credits?.nextRenewal
                  ? ` · renews ${new Date(credits.nextRenewal).toLocaleDateString()}`
                  : ''}
              </p>
              {credits ? (
                <p className="text-xs text-muted-foreground mt-2">
                  Lifetime used {formatCredits(credits.lifetimeUsed)} · granted{' '}
                  {formatCredits(credits.lifetimeGranted)} · refunded{' '}
                  {formatCredits(credits.lifetimeRefunded)}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={hasPaidSubscription ? 'success' : 'outline'}>
                {hasPaidSubscription ? 'Subscribed' : 'Free tier'}
              </Badge>
              {hasPaidSubscription ? (
                <Button size="sm" variant="outline" disabled={portal.isPending} onClick={() => portal.mutate()}>
                  Manage billing
                </Button>
              ) : null}
              <Button size="sm" variant="outline" disabled={topup.isPending} onClick={() => topup.mutate()}>
                Buy credits
              </Button>
            </div>
          </div>

          {summary.data?.estimatedRemainingAds ? (
            <p className="text-xs text-muted-foreground">
              Remaining capacity ≈ {formatCredits(summary.data.estimatedRemainingAds.image)} image ads or{' '}
              {formatCredits(summary.data.estimatedRemainingAds.video)} video ads.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Credits used (14 days)</CardTitle>
          </CardHeader>
          <CardContent>
            {summary.data?.dailyUsage?.length ? (
              <MiniBars points={summary.data.dailyUsage} valueKey="used" />
            ) : (
              <p className="text-sm text-muted-foreground">No usage yet this period.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Credits granted</CardTitle>
          </CardHeader>
          <CardContent>
            {summary.data?.dailyUsage?.length ? (
              <MiniBars points={summary.data.dailyUsage} valueKey="granted" />
            ) : (
              <p className="text-sm text-muted-foreground">No grants in this window.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Credits refunded</CardTitle>
          </CardHeader>
          <CardContent>
            {summary.data?.dailyUsage?.length ? (
              <MiniBars points={summary.data.dailyUsage} valueKey="refunded" />
            ) : (
              <p className="text-sm text-muted-foreground">No refunds in this window.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly usage</CardTitle>
          </CardHeader>
          <CardContent>
            {summary.data?.monthlyUsage?.length ? (
              <MiniBars points={summary.data.monthlyUsage} valueKey="used" />
            ) : (
              <p className="text-sm text-muted-foreground">No monthly history yet.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top consuming actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(summary.data?.topConsumingActions ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No committed spend yet.</p>
            ) : (
              summary.data!.topConsumingActions.map((row) => (
                <div key={row.action} className="flex justify-between text-sm">
                  <span>{row.action}</span>
                  <span className="tabular-nums font-medium">{formatCredits(row.credits)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Credit history</CardTitle>
            <CardDescription>Ledger of grants, reserves, publishes, and refunds.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-1 justify-end">
            {(['today', 'week', 'month', 'custom', 'all'] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={historyFilter === f ? 'default' : 'outline'}
                className="h-8 capitalize"
                onClick={() => setHistoryFilter(f)}
              >
                {f === 'all' ? 'All' : f === 'custom' ? 'Custom' : f}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {historyFilter === 'custom' ? (
            <div className="flex flex-wrap gap-2 items-end">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">From</p>
                <input
                  type="date"
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">To</p>
                <input
                  type="date"
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
              </div>
            </div>
          ) : null}
          {history.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Action</th>
                    <th className="px-3 py-2 font-medium">Credits</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {(history.data?.items ?? []).map((row) => (
                    <tr key={row.id} className="border-t">
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                        {new Date(row.date).toLocaleString()}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{row.action}</div>
                        <div className="text-xs text-muted-foreground">{row.description}</div>
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 tabular-nums font-medium',
                          row.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : '',
                        )}
                      >
                        {row.amount > 0 ? '+' : ''}
                        {formatCredits(row.amount)}
                      </td>
                      <td className="px-3 py-2 capitalize">{row.status}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground font-mono">
                        {row.referenceType ?? '—'}
                        {row.referenceId ? ` · ${row.referenceId.slice(0, 8)}` : ''}
                      </td>
                    </tr>
                  ))}
                  {(history.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                        No transactions in this range.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top-ups</CardTitle>
          <CardDescription>Purchase extra credits without changing your plan.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed px-4 py-6 text-center space-y-3">
            <p className="text-sm text-muted-foreground">Coming soon — Polar credit packs.</p>
            <Button variant="outline" disabled={topup.isPending} onClick={() => topup.mutate()}>
              Notify me / try top-up
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {planCards.map((plan) => {
          const isCurrent = plan.id === currentPlan;
          const entitlements = PLAN_ENTITLEMENTS[plan.id];
          const canCheckout = Boolean(token) && plan.checkoutEnabled && plan.id !== 'free';
          return (
            <Card
              key={plan.id}
              className={cn(
                'border-border/70',
                plan.id === 'pro' && 'border-[#1877F2]/35 shadow-sm',
                isCurrent && 'ring-1 ring-[#1877F2]/30',
              )}
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  <div className="flex gap-1.5">
                    {plan.priceSource === 'polar' ? (
                      <Badge variant="outline" className="text-[10px]">
                        Polar
                      </Badge>
                    ) : null}
                    {isCurrent ? <Badge variant="outline">Current</Badge> : null}
                  </div>
                </div>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-3xl font-semibold tracking-tight">
                  {formatPlanPrice(plan)}
                  {plan.price > 0 ? (
                    <span className="text-sm font-normal text-muted-foreground">/{plan.period}</span>
                  ) : null}
                </p>
                <p className="text-sm font-medium">
                  {formatCredits(plan.monthlyCreditGrant ?? entitlements.monthlyCreditGrant)} credits / month
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <CreditCostBadge costKey="imageAd" />
                  <CreditCostBadge costKey="videoAd" />
                  <CreditCostBadge costKey="carouselAd" />
                </div>
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {plan.features.map((feature) => (
                    <li key={feature}>• {feature}</li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  Max {entitlements.maxCreativesPerJob.toLocaleString()} creatives/job ·{' '}
                  {entitlements.maxMetaAdAccounts} ad accounts · {entitlements.storageGb} GB storage
                </p>
                {canCheckout ? (
                  <Button
                    className="w-full bg-[#1877F2] hover:bg-[#166fe0]"
                    disabled={checkout.isPending || isCurrent}
                    onClick={() => checkout.mutate(plan.id as PaidBillingPlanId)}
                  >
                    {isCurrent ? 'Current plan' : `Upgrade to ${plan.name}`}
                  </Button>
                ) : plan.id === 'free' ? (
                  <Button className="w-full" variant="outline" disabled>
                    Included
                  </Button>
                ) : (
                  <Button className="w-full" variant="outline" disabled>
                    Configure Polar product ID
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

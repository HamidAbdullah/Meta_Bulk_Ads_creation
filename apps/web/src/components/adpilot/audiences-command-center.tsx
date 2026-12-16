'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { AudienceKpiSet, AudiencesModuleResponse, HealthState } from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { api } from '@/lib/api';
import { withMetaAccountParam } from '@/lib/query-keys';
import { useDateFilter } from '@/hooks/use-date-filter';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { toDateFilterQuery, presetToApiPreset } from '@/lib/intelligence-types';
import { HealthBadge } from '@/components/adpilot/health-badge';
import { EvidenceRow } from '@/components/adpilot/evidence-row';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FeatureLockPanel, isFeatureLockedError } from '@/components/credits/feature-lock';
import { CreditCostBadge } from '@/components/credits/credit-cost-badge';

function money(n: number | null | undefined, currency = 'USD') {
  if (n == null || !Number.isFinite(n)) return '—';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: n >= 100 ? 0 : 2,
    }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
}

function num(n: number | null | undefined, digits = 0) {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits > 0 ? Math.min(digits, 2) : 0,
  });
}

function pct(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${n.toFixed(2)}%`;
}

function ratio(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${n.toFixed(2)}x`;
}

function KpiGrid({
  kpis,
  currency,
  judgments,
}: {
  kpis: AudienceKpiSet;
  currency: string;
  judgments?: Record<string, HealthState>;
}) {
  const cells: { key: string; label: string; value: string; group: string }[] = [
    { key: 'impressions', label: 'Impressions', value: num(kpis.impressions), group: 'Delivery' },
    { key: 'reach', label: 'Reach', value: num(kpis.reach), group: 'Delivery' },
    { key: 'frequency', label: 'Frequency', value: num(kpis.frequency, 2), group: 'Delivery' },
    { key: 'cpm', label: 'CPM', value: money(kpis.cpm, currency), group: 'Delivery' },
    { key: 'clicks', label: 'Clicks', value: num(kpis.clicks), group: 'Engagement' },
    { key: 'ctr', label: 'CTR', value: pct(kpis.ctr), group: 'Engagement' },
    { key: 'cpc', label: 'CPC', value: money(kpis.cpc, currency), group: 'Engagement' },
    {
      key: 'lpv',
      label: 'Landing page views',
      value: num(kpis.landingPageViews),
      group: 'Engagement',
    },
    { key: 'purchases', label: 'Purchases', value: num(kpis.purchases), group: 'Conversion' },
    {
      key: 'cvr',
      label: 'Conv. rate',
      value: pct(kpis.conversionRate),
      group: 'Conversion',
    },
    {
      key: 'cac',
      label: kpis.cacOrCpaLabel,
      value: money(kpis.cacOrCpa, currency),
      group: 'Conversion',
    },
    {
      key: 'value',
      label: 'Purchase value',
      value: money(kpis.purchaseValue, currency),
      group: 'Value',
    },
    { key: 'roas', label: 'ROAS', value: ratio(kpis.roas), group: 'Value' },
    { key: 'aov', label: 'AOV', value: money(kpis.aov, currency), group: 'Value' },
    { key: 'spend', label: 'Spend', value: money(kpis.spend, currency), group: 'Value' },
  ];

  const groups = ['Delivery', 'Engagement', 'Conversion', 'Value'];

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group}>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">
            {group}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {cells
              .filter((c) => c.group === group)
              .map((c) => {
                const j = judgments?.[c.key];
                return (
                  <div
                    key={c.key}
                    className="rounded-lg border border-border/50 px-3 py-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[11px] text-muted-foreground">{c.label}</p>
                      {j ? <HealthBadge state={j} className="scale-90 origin-right" /> : null}
                    </div>
                    <p className="text-sm font-semibold tabular-nums">{c.value}</p>
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

function InsightBar({
  summary,
  href,
  hrefLabel,
}: {
  summary: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <Card className="border-border/60 bg-muted/30">
      <CardContent className="flex flex-col sm:flex-row sm:items-center gap-3 py-4">
        <p className="text-sm flex-1">{summary}</p>
        {href ? (
          <Button asChild size="sm" variant="outline">
            <Link href={href}>{hrefLabel ?? 'Open'}</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function AudiencesCommandCenter() {
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const searchParams = useSearchParams();
  const defaultTab = searchParams.get('tab') ?? 'overall';
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();

  const queryKey = useMemo(
    () => ['adpilot-audiences', filterAccountId ?? 'all', datePreset, dateFilter] as const,
    [filterAccountId, datePreset, dateFilter],
  );

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey,
    enabled: Boolean(token),
    queryFn: () => {
      const params: Record<string, string> = {
        datePreset: presetToApiPreset(datePreset === 'custom' ? 'last_7d' : datePreset),
        ...toDateFilterQuery(dateFilter),
      };
      return api.get<AudiencesModuleResponse>(
        withMetaAccountParam('/adpilot/audiences', filterAccountId, params),
        token!,
      );
    },
    retry: (failureCount, err) => !isFeatureLockedError(err) && failureCount < 2,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (error && isFeatureLockedError(error)) {
    return (
      <FeatureLockPanel
        feature="audienceInsights"
        title="Audiences locked"
        description="Upgrade to Starter to unlock audience intelligence."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Audiences</h1>
            <CreditCostBadge costKey="aiAudienceInsight" />
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Overall → new vs existing → by audience
            {isFetching ? ' · Updating…' : ''}
          </p>
        </div>
        <DatePresetPicker
          preset={datePreset}
          onPresetChange={setDatePreset}
          filter={dateFilter}
          onFilterChange={setDateFilter}
        />
      </div>

      {!data?.available ? (
        <Alert variant="warning">
          <AlertTitle>Audience data unavailable</AlertTitle>
          <AlertDescription className="space-y-2 mt-1">
            <p>{data?.message ?? 'Connect a Meta ad account to load audience intelligence.'}</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Tabs defaultValue={defaultTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="overall">Overall</TabsTrigger>
            <TabsTrigger value="new-vs-existing">New vs existing</TabsTrigger>
            <TabsTrigger value="by-audience">By audience</TabsTrigger>
          </TabsList>

          <TabsContent value="overall" className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Spend', value: money(data.overall!.kpis.spend, data.currency) },
                {
                  label: 'Purchase value',
                  value: money(data.overall!.kpis.purchaseValue, data.currency),
                },
                { label: 'ROAS', value: ratio(data.overall!.kpis.roas) },
                { label: 'Purchases', value: num(data.overall!.kpis.purchases) },
              ].map((c) => (
                <Card key={c.label} className="border-border/60">
                  <CardHeader className="pb-2 pt-4 px-4">
                    <CardDescription>{c.label}</CardDescription>
                    <CardTitle className="text-xl tabular-nums">{c.value}</CardTitle>
                  </CardHeader>
                </Card>
              ))}
            </div>
            <Card className="border-border/60">
              <CardHeader>
                <CardTitle className="text-base">Delivery, engagement, conversion, value</CardTitle>
                <CardDescription>
                  Segment numbers on other tabs reconcile to these overall totals.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <KpiGrid kpis={data.overall!.kpis} currency={data.currency} />
              </CardContent>
            </Card>
            {data.overall?.insight ? <InsightBar {...data.overall.insight} /> : null}
          </TabsContent>

          <TabsContent value="new-vs-existing" className="space-y-4">
            {!data.storeConnected ? (
              <Alert>
                <AlertTitle>Store matching required</AlertTitle>
                <AlertDescription className="space-y-2 mt-1">
                  <p>
                    New vs existing is classified by matching Meta-attributed orders to Shopify
                    customer history — not Meta’s Advantage+ new-customer flag.
                  </p>
                  <Button asChild size="sm">
                    <Link href="/settings">Open integrations</Link>
                  </Button>
                </AlertDescription>
              </Alert>
            ) : !data.storeMatchingReady ? (
              <Alert variant="warning">
                <AlertTitle>Matching pipeline not ready</AlertTitle>
                <AlertDescription>
                  Shopify is connected, but order matching is not enabled yet. Purchases stay in
                  Unmatched so Overall totals still reconcile.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card className="border-border/60">
                <CardHeader className="pb-2 pt-4 px-4">
                  <CardDescription>New customer share</CardDescription>
                  <CardTitle className="text-xl tabular-nums">
                    {pct(
                      data.newVsExisting!.composites.newCustomerPurchaseShare != null
                        ? data.newVsExisting!.composites.newCustomerPurchaseShare * 100
                        : null,
                    )}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card className="border-border/60">
                <CardHeader className="pb-2 pt-4 px-4">
                  <CardDescription>Blended ROAS</CardDescription>
                  <CardTitle className="text-xl tabular-nums">
                    {ratio(data.newVsExisting!.composites.blendedRoas)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card className="border-border/60">
                <CardHeader className="pb-2 pt-4 px-4">
                  <CardDescription>60-day LTV:CAC</CardDescription>
                  <CardTitle className="text-xl tabular-nums">
                    {ratio(data.newVsExisting!.composites.ltvCac60d)}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>

            <div className="grid lg:grid-cols-3 gap-4">
              {data.newVsExisting!.segments.map((seg) => (
                <Card key={seg.segment} className="border-border/60">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">{seg.label}</CardTitle>
                      <Badge variant="secondary" className="text-[10px]">
                        {seg.segment}
                      </Badge>
                    </div>
                    <CardDescription>
                      Spend {money(seg.kpis.spend, data.currency)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <KpiGrid
                      kpis={seg.kpis}
                      currency={data.currency}
                      judgments={seg.judgments}
                    />
                  </CardContent>
                </Card>
              ))}
            </div>
            {data.newVsExisting?.insight ? <InsightBar {...data.newVsExisting.insight} /> : null}
          </TabsContent>

          <TabsContent value="by-audience" className="space-y-4">
            {data.byAudience!.overlaps.length > 0 ? (
              <Card className="border-border/60">
                <CardHeader>
                  <CardTitle className="text-base">Overlap analysis</CardTitle>
                  <CardDescription>
                    Evidence rows with a single action — same grammar as Home alerts.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {data.byAudience!.overlaps.map((o) => (
                    <EvidenceRow
                      key={o.id}
                      row={{
                        id: o.id,
                        title: `${o.leftName} ↔ ${o.rightName}`,
                        evidence: o.evidence,
                        actionLabel: o.actionLabel,
                        actionHref: o.actionHref,
                        severity: o.severity,
                        source: 'audience',
                      }}
                    />
                  ))}
                </CardContent>
              </Card>
            ) : null}

            <Card className="border-border/60">
              <CardHeader>
                <CardTitle className="text-base">By campaign / audience</CardTitle>
                <CardDescription>
                  Campaign-level split today; ad-set audience sync expands this table. New-customer
                  share fills in after store matching.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 pr-3 font-medium">Spend</th>
                      <th className="py-2 pr-3 font-medium">Purchases</th>
                      <th className="py-2 pr-3 font-medium">ROAS</th>
                      <th className="py-2 pr-3 font-medium">CTR</th>
                      <th className="py-2 pr-3 font-medium">Freq</th>
                      <th className="py-2 pr-3 font-medium">New %</th>
                      <th className="py-2 font-medium">Overlap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byAudience!.rows.map((r) => (
                      <tr key={r.id} className="border-b border-border/40">
                        <td className="py-2.5 pr-3 font-medium">
                          <span className="block">{r.name}</span>
                          <span className="text-[10px] text-muted-foreground uppercase">
                            {r.entityType}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {money(r.spend, data.currency)}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">{num(r.purchases)}</td>
                        <td className="py-2.5 pr-3 tabular-nums">{ratio(r.roas)}</td>
                        <td className="py-2.5 pr-3 tabular-nums">{pct(r.ctr)}</td>
                        <td className="py-2.5 pr-3 tabular-nums">{num(r.frequency, 2)}</td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {r.newCustomerShare != null ? pct(r.newCustomerShare * 100) : '—'}
                        </td>
                        <td className="py-2.5">
                          {r.overlapRisk ? (
                            <HealthBadge state={r.overlapRisk} />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {data.byAudience!.rows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-muted-foreground">
                          No audience insights in this window.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </CardContent>
            </Card>
            {data.byAudience?.insight ? <InsightBar {...data.byAudience.insight} /> : null}
          </TabsContent>
        </Tabs>
      )}

      <p className="text-xs text-muted-foreground">
        Legacy funnel view still available at{' '}
        <Link href="/audience-intelligence" className="underline underline-offset-2">
          /audience-intelligence
        </Link>
        .
      </p>
    </div>
  );
}

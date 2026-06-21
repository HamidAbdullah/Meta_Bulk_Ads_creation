'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  ShoppingCart,
  Percent,
  MousePointerClick,
  Sparkles,
} from 'lucide-react';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useGrowthHubQuery } from '@/hooks/use-intelligence-queries';
import { useDateFilter } from '@/hooks/use-date-filter';
import { formatCompact, formatSpend } from '@/lib/intelligence-types';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { MetricTile, MetricGridSkeleton } from '@/components/intelligence/metric-grid';
import { LazyLineChart } from '@/components/charts/lazy-charts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthStore } from '@/stores/auth-store';

export default function GrowthIntelligencePage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterLabel } = useAccountFilter();
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();
  const { filterAccountId } = useAccountFilter();

  const { data, isLoading, isFetching } = useGrowthHubQuery(token, filterAccountId, dateFilter);

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Growth Intelligence Hub</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filterLabel}
            {isFetching && !isLoading ? ' · Updating…' : ''}
          </p>
        </div>
        <DatePresetPicker
          preset={datePreset}
          onPresetChange={setDatePreset}
          filter={dateFilter}
          onFilterChange={setDateFilter}
        />
      </div>

      {data && !data.available && (
        <Alert variant="warning">
          <AlertTitle>Data unavailable</AlertTitle>
          <AlertDescription className="space-y-2 mt-1">
            <p>{data.message}</p>
            {'fix' in data && data.fix ? <p className="text-sm">{data.fix}</p> : null}
            <Button asChild size="sm" variant="outline">
              <Link href="/meta-assets">Manage Meta assets</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <MetricGridSkeleton count={8} />
      ) : data?.available ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-4 gap-3 sm:gap-4">
            <MetricTile label="Spend" value={formatSpend(data.metrics.spend, data.currency)} icon={DollarSign} />
            <MetricTile
              label="Revenue"
              value={data.conversionDataAvailable ? formatSpend(data.metrics.revenue, data.currency) : '—'}
              icon={TrendingUp}
              hint={!data.conversionDataAvailable ? 'Requires pixel' : undefined}
            />
            <MetricTile
              label="ROAS"
              value={data.conversionDataAvailable ? `${data.metrics.roas}x` : '—'}
              icon={Percent}
              hint={!data.conversionDataAvailable ? 'Requires pixel' : undefined}
            />
            <MetricTile
              label="MER"
              value={data.conversionDataAvailable ? `${data.metrics.mer}x` : '—'}
              icon={Percent}
            />
            <MetricTile
              label="Purchases"
              value={data.conversionDataAvailable ? String(data.metrics.purchases) : '—'}
              icon={ShoppingCart}
            />
            <MetricTile
              label="CPP"
              value={
                data.conversionDataAvailable && data.metrics.cpp > 0
                  ? formatSpend(data.metrics.cpp, data.currency)
                  : '—'
              }
              icon={DollarSign}
            />
            <MetricTile
              label="AOV"
              value={
                data.conversionDataAvailable && data.metrics.aov > 0
                  ? formatSpend(data.metrics.aov, data.currency)
                  : '—'
              }
              icon={DollarSign}
            />
            <MetricTile label="CTR" value={`${data.metrics.ctr.toFixed(2)}%`} icon={MousePointerClick} />
          </div>

          {!data.conversionDataAvailable && data.conversionNote ? (
            <Alert>
              <AlertTitle>Conversion metrics pending</AlertTitle>
              <AlertDescription>{data.conversionNote}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
            <Card className="border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">Daily spend</CardTitle>
                <CardDescription>Meta Ads Insights</CardDescription>
              </CardHeader>
              <CardContent className="h-56 sm:h-72">
                <LazyLineChart data={data.daily} currency={data.currency} dataKey="spend" />
              </CardContent>
            </Card>
            <Card className="border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">Daily impressions</CardTitle>
              </CardHeader>
              <CardContent className="h-56 sm:h-72">
                <LazyLineChart
                  data={data.daily}
                  currency={data.currency}
                  dataKey="impressions"
                  color="#10b981"
                  name="Impressions"
                />
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#1877F2]" />
                <CardTitle className="text-base sm:text-lg">AI Analysis</CardTitle>
              </div>
              <CardDescription>Provider: {data.analysis.provider}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                  What happened?
                </p>
                <p>{data.analysis.whatHappened || 'Analyzing account performance…'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                  Why did it happen?
                </p>
                <p>{data.analysis.whyHappened}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                  Recommended actions
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  {data.analysis.recommendedActions.map((action, i) => (
                    <li key={i}>{action}</li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          {data.campaigns.length > 0 && (
            <Card className="border-border/60 shadow-sm overflow-hidden">
              <CardHeader>
                <CardTitle className="text-base">Top campaigns</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto -mx-2 sm:mx-0">
                <div className="min-w-[520px] px-2 sm:px-0">
                  {data.campaigns.slice(0, 8).map((c) => (
                    <div
                      key={c.campaignId}
                      className="flex items-center justify-between py-3 border-b border-border/40 last:border-0 text-sm"
                    >
                      <span className="font-medium truncate pr-4">{c.campaignName}</span>
                      <div className="flex gap-4 shrink-0 tabular-nums text-muted-foreground">
                        <span>{formatCompact(c.spend)} spend</span>
                        <span>{c.ctr.toFixed(2)}% CTR</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}

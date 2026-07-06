'use client';

import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  ShoppingCart,
  Percent,
  MousePointerClick,
  Sparkles,
  Eye,
  Users,
  Link2,
} from 'lucide-react';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useGrowthHubQuery } from '@/hooks/use-intelligence-queries';
import { useDateFilter } from '@/hooks/use-date-filter';
import { formatSpend, formatSpendCompact, formatCount, formatPercent } from '@/lib/intelligence-types';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { MetricTile, MetricGridSkeleton } from '@/components/intelligence/metric-grid';
import { LazyLineChart } from '@/components/charts/lazy-charts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth-store';

export default function GrowthIntelligencePage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterLabel, filterAccountId } = useAccountFilter();
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();

  const { data, isLoading, isFetching } = useGrowthHubQuery(token, filterAccountId, dateFilter);

  const m = data?.available ? data.metrics : null;

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Growth Intelligence Hub</h1>
          <p className="text-sm text-muted-foreground mt-1 truncate">
            {filterLabel}
            {isFetching && !isLoading ? ' · Updating…' : ''}
          </p>
        </div>
        <DatePresetPicker
          className="w-full lg:max-w-2xl shrink-0"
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
        <MetricGridSkeleton count={12} />
      ) : data?.available && m ? (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
              Ad delivery
            </h2>
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              <MetricTile
                label="Spend"
                value={formatSpendCompact(m.spend ?? 0, data.currency)}
                icon={DollarSign}
                title={formatSpend(m.spend ?? 0, data.currency)}
              />
              <MetricTile label="Impressions" value={formatCount(m.impressions)} icon={Eye} />
              <MetricTile label="Clicks" value={formatCount(m.clicks)} icon={MousePointerClick} />
              <MetricTile label="CTR" value={formatPercent(m.ctr)} icon={Percent} />
              <MetricTile label="Reach" value={formatCount(m.reach)} icon={Users} />
              <MetricTile label="Frequency" value={(m.frequency ?? 0).toFixed(2)} icon={TrendingUp} />
              <MetricTile
                label="CPC"
                value={formatSpendCompact(m.cpc ?? 0, data.currency)}
                icon={DollarSign}
              />
              <MetricTile
                label="CPM"
                value={formatSpendCompact(m.cpm ?? 0, data.currency)}
                icon={DollarSign}
              />
              <MetricTile label="Link clicks" value={formatCount(m.linkClicks)} icon={Link2} />
            </div>
          </section>

          {!data.conversionDataAvailable && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Conversions
              </h2>
              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                <MetricTile
                  label="Revenue"
                  value="—"
                  icon={TrendingUp}
                  hint="Requires pixel"
                />
                <MetricTile label="ROAS" value="—" icon={Percent} hint="Requires pixel" />
                <MetricTile label="Purchases" value="—" icon={ShoppingCart} hint="Requires pixel" />
                <MetricTile label="CPP" value="—" icon={DollarSign} hint="Requires pixel" />
                <MetricTile label="AOV" value="—" icon={DollarSign} hint="Requires pixel" />
              </div>
              {data.conversionNote ? (
                <Alert>
                  <AlertTitle>Conversion metrics pending</AlertTitle>
                  <AlertDescription>{data.conversionNote}</AlertDescription>
                </Alert>
              ) : null}
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
            <Card className="border-border/60 shadow-sm min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Daily spend</CardTitle>
                <CardDescription>Meta Ads Insights</CardDescription>
              </CardHeader>
              <CardContent className="h-56 sm:h-64 min-w-0">
                <LazyLineChart data={data.daily} currency={data.currency} dataKey="spend" />
              </CardContent>
            </Card>
            <Card className="border-border/60 shadow-sm min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Daily impressions</CardTitle>
              </CardHeader>
              <CardContent className="h-56 sm:h-64 min-w-0">
                <LazyLineChart
                  data={data.daily}
                  currency={data.currency}
                  dataKey="impressions"
                  color="#10b981"
                  name="Impressions"
                  valueFormat="number"
                />
              </CardContent>
            </Card>
            <Card className="border-border/60 shadow-sm min-w-0 lg:col-span-2 xl:col-span-1">
              <CardHeader>
                <CardTitle className="text-base">Daily clicks</CardTitle>
              </CardHeader>
              <CardContent className="h-56 sm:h-64 min-w-0">
                <LazyLineChart
                  data={data.daily}
                  currency={data.currency}
                  dataKey="clicks"
                  color="#f59e0b"
                  name="Clicks"
                  valueFormat="number"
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
                <CardDescription>
                  {data.campaigns.length} campaign{data.campaigns.length === 1 ? '' : 's'} in range
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
                      <th className="pb-2 pr-4 font-medium">Campaign</th>
                      <th className="pb-2 pr-4 font-medium text-right">Spend</th>
                      <th className="pb-2 pr-4 font-medium text-right">Impressions</th>
                      <th className="pb-2 pr-4 font-medium text-right">Clicks</th>
                      <th className="pb-2 font-medium text-right">CTR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns.slice(0, 10).map((c) => (
                      <tr key={c.campaignId} className="border-b border-border/40 last:border-0">
                        <td className="py-3 pr-4 font-medium max-w-[200px] truncate" title={c.campaignName}>
                          {c.campaignName}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums">
                          {formatSpendCompact(c.spend ?? 0, data.currency)}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums">
                          {formatCount(c.impressions)}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums">{formatCount(c.clicks)}</td>
                        <td className="py-3 text-right tabular-nums">{formatPercent(c.ctr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}

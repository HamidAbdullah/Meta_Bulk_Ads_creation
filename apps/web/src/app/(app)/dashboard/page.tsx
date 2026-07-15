'use client';

import Link from 'next/link';
import { memo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Plug,
  Zap,
  Upload,
  Megaphone,
  ArrowRight,
  DollarSign,
  Eye,
  MousePointerClick,
} from 'lucide-react';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useBriefingQuery } from '@/hooks/use-intelligence-queries';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { useGrowthHubQuery } from '@/hooks/use-intelligence-queries';
import { useDateFilter } from '@/hooks/use-date-filter';
import {
  formatCompact,
  formatSpend,
  DATE_PRESETS,
  toDateFilterQuery,
  type DateFilterValue,
} from '@/lib/intelligence-types';
import { AiDailyBriefing } from '@/components/intelligence/ai-briefing';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { MetricTile, MetricGridSkeleton } from '@/components/intelligence/metric-grid';
import { LazyBarChart } from '@/components/charts/lazy-charts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';

const QuickLinks = memo(function QuickLinks() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
      {[
        { href: '/intelligence', label: 'Growth Hub' },
        { href: '/creative-intelligence', label: 'Creative Intel' },
        { href: '/audience-intelligence', label: 'Audience' },
        { href: '/upload-job', label: 'Bulk Upload' },
      ].map((link) => (
        <Button key={link.href} asChild variant="outline" size="sm" className="justify-between h-auto py-3">
          <Link href={link.href}>
            {link.label}
            <ArrowRight className="h-3.5 w-3.5 opacity-50" />
          </Link>
        </Button>
      ))}
    </div>
  );
});

type DashboardData = {
  metaConnected: boolean;
  totalCampaigns: number;
  totalAdsCreated: number;
  activeJobs: number;
  uploadSuccessRate: number;
  charts: {
    dailyUploads: { date: string; created: number }[];
    datePreset?: string;
  };
  recentActivity: { id: string; name: string; status: string; createdAt: string }[];
};

function dateFilterKey(filter: DateFilterValue): string {
  return filter.mode === 'custom' ? `custom:${filter.since}:${filter.until}` : filter.preset;
}

export default function DashboardPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();

  const dateKey = dateFilterKey(dateFilter);

  const { data: dashboard, isLoading: dashLoading } = useQuery({
    queryKey: queryKeys.dashboard(filterAccountId, dateKey),
    queryFn: () =>
      api.get<DashboardData>(
        withMetaAccountParam('/metrics/dashboard', filterAccountId, toDateFilterQuery(dateFilter)),
        token,
      ),
    enabled: Boolean(token),
    staleTime: 120_000,
  });

  const {
    data: briefing,
    isLoading: briefingLoading,
    isFetching,
  } = useBriefingQuery(token, filterAccountId, dateFilter);

  const { data: growth } = useGrowthHubQuery(
    token,
    filterAccountId,
    dateFilter,
    dashboard?.metaConnected,
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Daily Briefing</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filterAccountId ? filterLabel : 'All ad accounts'}
            {isFetching && !briefingLoading ? ' · Updating…' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DatePresetPicker
            preset={datePreset}
            onPresetChange={setDatePreset}
            filter={dateFilter}
            onFilterChange={setDateFilter}
          />
          <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]" size="sm">
            <Link href="/upload-job">
              <Zap className="h-4 w-4 mr-1.5" />
              Bulk upload
            </Link>
          </Button>
        </div>
      </div>

      {!dashLoading && dashboard && !dashboard.metaConnected && (
        <Alert variant="warning">
          <Plug className="h-4 w-4" />
          <AlertTitle>Connect Meta to unlock AI insights</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2 mt-1">
            Link your Facebook account to sync ad accounts and generate intelligence.
            <Button asChild size="sm" variant="outline" className="ml-auto">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {briefing && !briefing.available && dashboard?.metaConnected && (
        <Alert variant="warning">
          <AlertTitle>Insights unavailable</AlertTitle>
          <AlertDescription className="space-y-2 mt-1">
            <p>{briefing.message}</p>
            {briefing.fix ? <p className="text-sm">{briefing.fix}</p> : null}
          </AlertDescription>
        </Alert>
      )}

      <AiDailyBriefing
        items={briefing?.items ?? []}
        provider={briefing?.provider}
        isLoading={briefingLoading && dashboard?.metaConnected}
      />

      {growth?.available ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricTile
            label="Spend"
            value={formatSpend(growth.metrics.spend, growth.currency)}
            icon={DollarSign}
          />
          <MetricTile
            label="Impressions"
            value={formatCompact(growth.metrics.impressions)}
            icon={Eye}
          />
          <MetricTile label="Clicks" value={formatCompact(growth.metrics.clicks)} icon={MousePointerClick} />
          <MetricTile label="CTR" value={`${(growth.metrics.ctr ?? 0).toFixed(2)}%`} icon={Megaphone} />
        </div>
      ) : dashLoading ? (
        <MetricGridSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricTile label="Campaigns" value={String(dashboard?.totalCampaigns ?? 0)} icon={Megaphone} />
          <MetricTile label="Ads created" value={String(dashboard?.totalAdsCreated ?? 0)} icon={Upload} />
          <MetricTile label="Active jobs" value={String(dashboard?.activeJobs ?? 0)} icon={Upload} />
          <MetricTile label="Success rate" value={`${dashboard?.uploadSuccessRate ?? 0}%`} icon={Zap} />
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Explore intelligence</h2>
        <QuickLinks />
      </section>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
        <Card className="lg:col-span-2 border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Upload activity</CardTitle>
            <CardDescription>
              {dateFilter.mode === 'custom'
                ? `${dateFilter.since} → ${dateFilter.until}`
                : DATE_PRESETS.find((p) => p.apiPreset === dateFilter.preset)?.label ?? 'Selected range'}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-56 sm:h-72">
            {dashLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <LazyBarChart data={dashboard?.charts.dailyUploads ?? []} />
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Recent jobs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)
            ) : !dashboard?.recentActivity?.length ? (
              <p className="text-sm text-muted-foreground">No upload jobs yet.</p>
            ) : (
              dashboard.recentActivity.slice(0, 5).map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2 text-sm hover:bg-muted/50 transition-colors"
                >
                  <span className="truncate font-medium">{job.name}</span>
                  <span className="text-xs text-muted-foreground shrink-0 ml-2">{job.status}</span>
                </Link>
              ))
            )}
            <Button asChild variant="outline" size="sm" className="w-full mt-2">
              <Link href="/jobs">View all jobs</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

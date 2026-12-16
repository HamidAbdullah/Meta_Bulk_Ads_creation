'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  DollarSign,
  Megaphone,
  TrendingUp,
  Workflow,
  MousePointerClick,
  Eye,
  Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { MetricTile, MetricGridSkeleton } from '@/components/intelligence/metric-grid';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LazyLineChart, LazyBarChart } from '@/components/charts/lazy-charts';
import { formatSpend, formatSpendCompact, formatCount, formatPercent } from '@/lib/intelligence-types';

type DashboardMetrics = {
  totalJobs: number;
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  totalCampaigns: number;
  totalAdsCreated: number;
  uploadSuccessRate: number;
  metaConnected: boolean;
  adAccounts: number;
  charts: {
    dailyUploads: Array<{ date: string; uploads: number; created: number; failed: number }>;
  };
  recentActivity: Array<{
    id: string;
    name: string;
    status: string;
    createdAds: number;
    failedAds: number;
    totalCreatives: number;
    createdAt: string;
  }>;
};

type AdInsightsResponse =
  | {
      available: true;
      currency: string;
      summary: {
        spend: number;
        impressions: number;
        clicks: number;
        ctr: number;
        reach: number;
        cpc: number;
        cpm: number;
        inlineLinkClicks: number;
      };
      daily: Array<{ date: string; spend: number; impressions: number; clicks: number }>;
    }
  | {
      available: false;
      message: string;
      fix?: string;
    };

export function DashboardOverview() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();

  const { data: dashboard, isLoading: dashboardLoading } = useQuery({
    queryKey: queryKeys.dashboard(filterAccountId),
    queryFn: () =>
      api.get<DashboardMetrics>(withMetaAccountParam('/metrics/dashboard', filterAccountId), token),
    enabled: Boolean(token),
    staleTime: 60_000,
  });

  const { data: insights, isLoading: insightsLoading } = useQuery({
    queryKey: queryKeys.adInsights(filterAccountId, 'last_7d'),
    queryFn: () =>
      api.get<AdInsightsResponse>(
        withMetaAccountParam('/metrics/ad-insights', filterAccountId, { datePreset: 'last_7d' }),
        token,
      ),
    enabled: Boolean(token),
    staleTime: 120_000,
  });

  const loading = dashboardLoading || insightsLoading;

  if (loading) {
    return <MetricGridSkeleton count={10} />;
  }

  if (!dashboard?.metaConnected) {
    return (
      <Alert>
        <AlertTitle>Connect Meta to see performance</AlertTitle>
        <AlertDescription className="space-y-2 mt-1">
          <p>Paste a User access token to sync ad accounts, campaigns, and insights.</p>
          <Button asChild size="sm" variant="outline">
            <Link href="/meta-assets">Connect Meta</Link>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const spendAvailable = insights?.available === true;
  const currency = spendAvailable ? insights.currency : 'USD';
  const s = spendAvailable ? insights.summary : null;

  return (
    <div className="space-y-6 min-w-0">
      <p className="text-sm text-muted-foreground truncate">{filterLabel}</p>

      {insights && !insights.available && (
        <Alert variant="warning">
          <AlertTitle>Ads insights unavailable</AlertTitle>
          <AlertDescription className="space-y-1 mt-1">
            <p>{insights.message}</p>
            {'fix' in insights && insights.fix ? <p className="text-sm">{insights.fix}</p> : null}
          </AlertDescription>
        </Alert>
      )}

      {s && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Meta ads (7 days)
          </h3>
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            <MetricTile
              label="Spend"
              value={formatSpendCompact(s.spend ?? 0, currency)}
              title={formatSpend(s.spend ?? 0, currency)}
              icon={DollarSign}
            />
            <MetricTile label="Impressions" value={formatCount(s.impressions)} icon={Eye} />
            <MetricTile label="Clicks" value={formatCount(s.clicks)} icon={MousePointerClick} />
            <MetricTile label="CTR" value={formatPercent(s.ctr)} icon={TrendingUp} />
            <MetricTile label="Reach" value={formatCount(s.reach)} icon={Users} />
            <MetricTile
              label="CPC"
              value={formatSpendCompact(s.cpc ?? 0, currency)}
              icon={DollarSign}
            />
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Upload pipeline
        </h3>
        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <MetricTile label="Active jobs" value={String(dashboard.activeJobs)} icon={Workflow} />
          <MetricTile label="Ads created" value={String(dashboard.totalAdsCreated)} icon={Megaphone} />
          <MetricTile label="Campaigns" value={String(dashboard.totalCampaigns)} icon={Megaphone} />
          <MetricTile
            label="Upload success"
            value={`${dashboard.uploadSuccessRate}%`}
            icon={TrendingUp}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
        {spendAvailable && insights.daily.length > 0 && (
          <Card className="border-border/60 shadow-sm min-w-0">
            <CardHeader>
              <CardTitle className="text-base">Daily spend</CardTitle>
              <CardDescription>Last 7 days · Meta Ads Insights</CardDescription>
            </CardHeader>
            <CardContent className="h-56 sm:h-64 min-w-0">
              <LazyLineChart data={insights.daily} currency={currency} dataKey="spend" />
            </CardContent>
          </Card>
        )}

        {dashboard.charts.dailyUploads.length > 0 && (
          <Card className="border-border/60 shadow-sm min-w-0">
            <CardHeader>
              <CardTitle className="text-base">Upload activity</CardTitle>
              <CardDescription>Ads created per day</CardDescription>
            </CardHeader>
            <CardContent className="h-56 sm:h-64 min-w-0">
              <LazyBarChart
                data={dashboard.charts.dailyUploads.map((d) => ({
                  date: d.date,
                  created: d.created,
                  uploads: d.uploads,
                }))}
              />
            </CardContent>
          </Card>
        )}
      </div>

      {dashboard.recentActivity.length > 0 ? (
        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Recent jobs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashboard.recentActivity.slice(0, 5).map((job) => (
              <Link
                key={job.id}
                href={`/jobs/${job.id}`}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 rounded-md border px-3 py-2 text-sm hover:bg-muted/40 transition-colors"
              >
                <span className="font-medium truncate">{job.name}</span>
                <span className="text-muted-foreground shrink-0 tabular-nums text-xs sm:text-sm">
                  {job.createdAds}/{job.totalCreatives} · {job.status}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border/60 shadow-sm">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No upload jobs yet.{' '}
            <Link href="/upload-job" className="text-[#1877F2] hover:underline">
              Start a bulk upload
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

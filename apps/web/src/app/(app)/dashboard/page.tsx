'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';
import {
  Building2,
  CheckCircle2,
  Layers,
  Megaphone,
  Plug,
  Upload,
  Zap,
  Activity,
  Eye,
  MousePointerClick,
  DollarSign,
  Users,
  TrendingUp,
} from 'lucide-react';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';

type DashboardData = {
  totalJobs: number;
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  totalCampaigns: number;
  totalAdSets: number;
  totalAdsCreated: number;
  uploadSuccessRate: number;
  connectedAccounts: number;
  adAccounts: number;
  metaConnected: boolean;
  charts: {
    dailyUploads: {
      date: string;
      uploads: number;
      created: number;
      failed: number;
      successRate: number;
      failureRate: number;
    }[];
  };
  recentActivity: {
    id: string;
    name: string;
    status: string;
    createdAds: number;
    failedAds: number;
    totalCreatives: number;
    createdAt: string;
  }[];
};

type AdInsightsDatePreset = 'last_7d' | 'last_14d' | 'last_30d';

type AdInsightsData =
  | {
      available: true;
      metaAccountName: string;
      datePreset: string;
      currency: string;
      hasActivity: boolean;
      summary: {
        impressions: number;
        clicks: number;
        spend: number;
        reach: number;
        ctr: number;
        cpc: number;
        cpm: number;
        frequency: number;
        inlineLinkClicks: number;
      };
      daily: {
        date: string;
        impressions: number;
        clicks: number;
        spend: number;
        reach: number;
        inlineLinkClicks: number;
      }[];
      campaigns: {
        campaignId: string;
        campaignName: string;
        impressions: number;
        clicks: number;
        spend: number;
        reach: number;
        ctr: number;
        cpc: number;
        cpm: number;
        inlineLinkClicks: number;
      }[];
      pageInsights: {
        pageId: string;
        pageName: string | null;
        summary: {
          pageImpressions: number;
          pageEngagedUsers: number;
          pagePostEngagements: number;
          pageFans: number;
        };
        source: string;
      } | null;
    }
  | {
      available: false;
      reason: string;
      message: string;
      fix?: string;
    };

const DATE_PRESETS: { value: AdInsightsDatePreset; label: string }[] = [
  { value: 'last_7d', label: 'Last 7 days' },
  { value: 'last_14d', label: 'Last 14 days' },
  { value: 'last_30d', label: 'Last 30 days' },
];

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function formatSpend(n: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

function statusVariant(status: string): 'success' | 'warning' | 'destructive' | 'secondary' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'PROCESSING' || status === 'QUEUED') return 'warning';
  if (status === 'FAILED' || status === 'PARTIALLY_FAILED') return 'destructive';
  return 'secondary';
}

export default function DashboardPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const [datePreset, setDatePreset] = useState<AdInsightsDatePreset>('last_7d');

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.dashboard(filterAccountId),
    queryFn: () =>
      api.get<DashboardData>(withMetaAccountParam('/metrics/dashboard', filterAccountId), token),
    enabled: Boolean(token),
    staleTime: 30_000,
  });

  const {
    data: insights,
    isLoading: insightsLoading,
    isFetching: insightsFetching,
  } = useQuery({
    queryKey: queryKeys.adInsights(filterAccountId, datePreset),
    queryFn: () =>
      api.get<AdInsightsData>(
        withMetaAccountParam('/metrics/ad-insights', filterAccountId, { datePreset }),
        token,
      ),
    enabled: Boolean(token) && Boolean(data?.metaConnected),
    staleTime: 60_000,
  });

  const stats = [
    {
      label: 'Connected accounts',
      value: data?.connectedAccounts ?? 0,
      icon: Plug,
      href: '/meta-assets',
    },
    { label: 'Ad accounts', value: data?.adAccounts ?? 0, icon: Building2, href: '/meta-assets' },
    { label: 'Campaigns', value: data?.totalCampaigns ?? 0, icon: Megaphone, href: '/campaigns' },
    { label: 'Ads uploaded', value: data?.totalAdsCreated ?? 0, icon: Upload, href: '/jobs' },
    { label: 'Active jobs', value: data?.activeJobs ?? 0, icon: Activity, href: '/jobs' },
    { label: 'Success rate', value: `${data?.uploadSuccessRate ?? 0}%`, icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-1">
            {filterAccountId ? filterLabel : 'All ad accounts'}
            {isFetching && !isLoading ? ' · Updating…' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/meta-assets">
              <Layers className="h-4 w-4 mr-1.5" />
              Manage assets
            </Link>
          </Button>
          <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]" size="sm">
            <Link href="/upload-job">
              <Zap className="h-4 w-4 mr-1.5" />
              Bulk upload
            </Link>
          </Button>
        </div>
      </div>

      {!isLoading && data && !data.metaConnected && (
        <Alert variant="warning">
          <Plug className="h-4 w-4" />
          <AlertTitle>Meta not connected</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2 mt-1">
            Connect Facebook to sync ad accounts and start creating campaigns.
            <Button asChild size="sm" variant="outline" className="ml-auto">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {isLoading
          ? Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}>
                <CardHeader className="pb-2">
                  <Skeleton className="h-4 w-20" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-8 w-16" />
                </CardContent>
              </Card>
            ))
          : stats.map((s) => {
              const Icon = s.icon;
              const inner = (
                <Card className="border-border/60 shadow-sm hover:shadow-md transition-shadow h-full">
                  <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                    <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      {s.label}
                    </CardTitle>
                    <Icon className="h-4 w-4 text-muted-foreground/60" />
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold tabular-nums">{s.value}</p>
                  </CardContent>
                </Card>
              );
              return s.href ? (
                <Link key={s.label} href={s.href} className="block">
                  {inner}
                </Link>
              ) : (
                <div key={s.label}>{inner}</div>
              );
            })}
      </div>

      {data?.metaConnected && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Meta ad performance</h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                {insights?.available
                  ? `${insights.metaAccountName} · ${DATE_PRESETS.find((p) => p.value === datePreset)?.label ?? datePreset}`
                  : filterAccountId
                    ? filterLabel
                    : 'Selected ad account'}
                {insightsFetching && !insightsLoading ? ' · Updating…' : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {DATE_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  size="sm"
                  variant={datePreset === preset.value ? 'default' : 'outline'}
                  className={datePreset === preset.value ? 'bg-[#1877F2] hover:bg-[#166fe0]' : ''}
                  onClick={() => setDatePreset(preset.value)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          {insightsLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Card key={i}>
                  <CardHeader className="pb-2">
                    <Skeleton className="h-4 w-20" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-8 w-16" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : insights && !insights.available ? (
            <Alert variant="warning">
              <TrendingUp className="h-4 w-4" />
              <AlertTitle>Ads Insights unavailable</AlertTitle>
              <AlertDescription className="space-y-2 mt-1">
                <p>{insights.message}</p>
                {insights.fix ? <p className="text-sm">{insights.fix}</p> : null}
                <Button asChild size="sm" variant="outline">
                  <Link href="/meta-assets">Reconnect Meta</Link>
                </Button>
              </AlertDescription>
            </Alert>
          ) : insights?.available ? (
            <>
              {!filterAccountId && (
                <Alert>
                  <TrendingUp className="h-4 w-4" />
                  <AlertTitle>Select an ad account</AlertTitle>
                  <AlertDescription>
                    Use the ad account filter in the header to pick a specific account (e.g. La mode
                    Atelier) for accurate Meta performance data.
                  </AlertDescription>
                </Alert>
              )}

              {!insights.hasActivity && (
                <Alert>
                  <TrendingUp className="h-4 w-4" />
                  <AlertTitle>No ad activity in this period</AlertTitle>
                  <AlertDescription>
                    Meta returned live data for {insights.metaAccountName}, but there were no
                    impressions or spend in the selected date range. Try Last 30 days or confirm
                    campaigns are running in Ads Manager.
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
                {[
                  {
                    label: 'Impressions',
                    value: formatCompact(insights.summary.impressions),
                    icon: Eye,
                  },
                  {
                    label: 'Clicks',
                    value: formatCompact(insights.summary.clicks),
                    icon: MousePointerClick,
                  },
                  {
                    label: 'Link clicks',
                    value: formatCompact(insights.summary.inlineLinkClicks),
                    icon: MousePointerClick,
                  },
                  {
                    label: 'Spend',
                    value: formatSpend(insights.summary.spend, insights.currency),
                    icon: DollarSign,
                  },
                  {
                    label: 'Reach',
                    value: formatCompact(insights.summary.reach),
                    icon: Users,
                  },
                  {
                    label: 'CTR',
                    value: `${insights.summary.ctr.toFixed(2)}%`,
                    icon: TrendingUp,
                  },
                  {
                    label: 'CPC',
                    value: formatSpend(insights.summary.cpc, insights.currency),
                    icon: DollarSign,
                  },
                  {
                    label: 'CPM',
                    value: formatSpend(insights.summary.cpm, insights.currency),
                    icon: DollarSign,
                  },
                ].map((s) => {
                  const Icon = s.icon;
                  return (
                    <Card key={s.label} className="border-border/60 shadow-sm">
                      <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          {s.label}
                        </CardTitle>
                        <Icon className="h-4 w-4 text-muted-foreground/60" />
                      </CardHeader>
                      <CardContent>
                        <p className="text-2xl font-bold tabular-nums">{s.value}</p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <Card className="border-border/60 shadow-sm">
                  <CardHeader>
                    <CardTitle>Daily spend</CardTitle>
                    <CardDescription>From Meta Ads Insights API</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={insights.daily}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis tickFormatter={(v) => formatSpend(v, insights.currency)} />
                        <Tooltip formatter={(v: number) => formatSpend(v, insights.currency)} />
                        <Line
                          type="monotone"
                          dataKey="spend"
                          stroke="#1877F2"
                          strokeWidth={2}
                          dot={false}
                          name="Spend"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="border-border/60 shadow-sm">
                  <CardHeader>
                    <CardTitle>Daily impressions</CardTitle>
                    <CardDescription>From Meta Ads Insights API</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={insights.daily}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis tickFormatter={formatCompact} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="impressions"
                          stroke="#10b981"
                          strokeWidth={2}
                          dot={false}
                          name="Impressions"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>

              {insights.pageInsights && (
                <Card className="border-border/60 shadow-sm">
                  <CardHeader>
                    <CardTitle>Facebook Page insights</CardTitle>
                    <CardDescription>
                      {insights.pageInsights.pageName ?? 'Connected Page'} · read_insights ·{' '}
                      {insights.pageInsights.source}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      {[
                        {
                          label: 'Page impressions',
                          value: formatCompact(insights.pageInsights.summary.pageImpressions),
                        },
                        {
                          label: 'Engaged users',
                          value: formatCompact(insights.pageInsights.summary.pageEngagedUsers),
                        },
                        {
                          label: 'Post engagements',
                          value: formatCompact(insights.pageInsights.summary.pagePostEngagements),
                        },
                        {
                          label: 'Page fans',
                          value: formatCompact(insights.pageInsights.summary.pageFans),
                        },
                      ].map((item) => (
                        <div key={item.label} className="rounded-lg border border-border/60 p-4">
                          <p className="text-xs text-muted-foreground uppercase tracking-wide">
                            {item.label}
                          </p>
                          <p className="text-2xl font-bold tabular-nums mt-1">{item.value}</p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {insights.campaigns.length > 0 && (
                <Card className="border-border/60 shadow-sm">
                  <CardHeader>
                    <CardTitle>Campaign performance</CardTitle>
                    <CardDescription>Top campaigns for the selected period</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="pb-3 font-medium">Campaign</th>
                            <th className="pb-3 font-medium text-right">Impressions</th>
                            <th className="pb-3 font-medium text-right">Clicks</th>
                            <th className="pb-3 font-medium text-right">Link clicks</th>
                            <th className="pb-3 font-medium text-right">Spend</th>
                            <th className="pb-3 font-medium text-right">CPC</th>
                            <th className="pb-3 font-medium text-right">CTR</th>
                          </tr>
                        </thead>
                        <tbody>
                          {insights.campaigns.map((c) => (
                            <tr key={c.campaignId || c.campaignName} className="border-b border-border/40 last:border-0">
                              <td className="py-3 font-medium">{c.campaignName}</td>
                              <td className="py-3 text-right tabular-nums text-muted-foreground">
                                {formatCompact(c.impressions)}
                              </td>
                              <td className="py-3 text-right tabular-nums text-muted-foreground">
                                {formatCompact(c.clicks)}
                              </td>
                              <td className="py-3 text-right tabular-nums text-muted-foreground">
                                {formatCompact(c.inlineLinkClicks)}
                              </td>
                              <td className="py-3 text-right tabular-nums text-muted-foreground">
                                {formatSpend(c.spend, insights.currency)}
                              </td>
                              <td className="py-3 text-right tabular-nums text-muted-foreground">
                                {formatSpend(c.cpc, insights.currency)}
                              </td>
                              <td className="py-3 text-right tabular-nums text-muted-foreground">
                                {c.ctr.toFixed(2)}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          ) : null}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle>Daily ads created</CardTitle>
            <CardDescription>Last 30 days</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.dailyUploads ?? []}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="created" fill="#1877F2" name="Ads created" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href="/campaigns/new">Create campaign</Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href="/upload-job">Bulk upload</Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href="/meta-assets">Manage assets</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/60 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Latest bulk upload jobs</CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/jobs">View all</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !data?.recentActivity?.length ? (
            <EmptyState
              icon={Upload}
              title="No upload jobs yet"
              description="Start a bulk upload to create ads from your creatives."
              actionLabel="Start bulk upload"
              actionHref="/upload-job"
              className="py-10 border-none bg-transparent"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Job</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Ads</th>
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {data.recentActivity.map((job) => (
                    <tr key={job.id} className="border-b border-border/40 last:border-0">
                      <td className="py-3 font-medium">{job.name}</td>
                      <td className="py-3">
                        <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                      </td>
                      <td className="py-3 tabular-nums text-muted-foreground">
                        {job.createdAds}/{job.totalCreatives}
                      </td>
                      <td className="py-3 text-muted-foreground">
                        {new Date(job.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 text-right">
                        <Link href={`/jobs/${job.id}`} className="text-[#1877F2] hover:underline text-sm">
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">System status</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-4 text-sm">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${data?.metaConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
            Meta {data?.metaConnected ? 'connected' : 'not connected'}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            API operational
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

'use client';

import Link from 'next/link';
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

function statusVariant(status: string): 'success' | 'warning' | 'destructive' | 'secondary' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'PROCESSING' || status === 'QUEUED') return 'warning';
  if (status === 'FAILED' || status === 'PARTIALLY_FAILED') return 'destructive';
  return 'secondary';
}

export default function DashboardPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.dashboard(filterAccountId),
    queryFn: () =>
      api.get<DashboardData>(withMetaAccountParam('/metrics/dashboard', filterAccountId), token),
    enabled: Boolean(token),
    staleTime: 30_000,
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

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
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Zap } from 'lucide-react';

type DashboardData = {
  totalJobs: number;
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  totalCampaigns: number;
  totalAdSets: number;
  totalAdsCreated: number;
  uploadSuccessRate: number;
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
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardData>('/metrics/dashboard', token),
  });

  const stats = [
    { label: 'Campaigns', value: data?.totalCampaigns ?? 0 },
    { label: 'Ad Sets', value: data?.totalAdSets ?? 0 },
    { label: 'Upload Jobs', value: data?.totalJobs ?? 0 },
    { label: 'Ads Created', value: data?.totalAdsCreated ?? 0 },
    { label: 'Success Rate', value: `${data?.uploadSuccessRate ?? 0}%` },
    { label: 'Failed Jobs', value: data?.failedJobs ?? 0 },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-1">Bulk Meta ad creation at a glance</p>
        </div>
        <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
          <Link href="/upload-job">
            <Zap className="h-4 w-4 mr-2" />
            New bulk upload
          </Link>
        </Button>
      </div>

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
          : stats.map((s) => (
              <Card key={s.label} className="border-border/60 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {s.label}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold tabular-nums">{s.value}</p>
                </CardContent>
              </Card>
            ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle>Daily ads created</CardTitle>
            <CardDescription>Creatives processed per day (last 30 days)</CardDescription>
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
            <CardTitle>Upload activity</CardTitle>
            <CardDescription>Jobs started per day</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.dailyUploads ?? []}>
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="uploads" fill="hsl(var(--muted-foreground))" name="Jobs" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <CardTitle>Success vs failed</CardTitle>
          <CardDescription>Daily ad-level outcomes</CardDescription>
        </CardHeader>
        <CardContent className="h-64">
          {isLoading ? (
            <Skeleton className="h-full w-full" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.charts.dailyUploads ?? []}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Line type="monotone" dataKey="successRate" stroke="#22c55e" name="Success %" strokeWidth={2} />
                <Line type="monotone" dataKey="failureRate" stroke="#ef4444" name="Failure %" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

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
            <p className="text-sm text-muted-foreground py-8 text-center">No upload jobs yet. Start a bulk upload.</p>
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
                        {job.failedAds > 0 && (
                          <span className="text-destructive ml-1">({job.failedAds} failed)</span>
                        )}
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
    </div>
  );
}

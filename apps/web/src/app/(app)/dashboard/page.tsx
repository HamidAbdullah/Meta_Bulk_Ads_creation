'use client';

import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function DashboardPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<{
      totalJobs: number;
      activeJobs: number;
      completedJobs: number;
      failedJobs: number;
      totalAdsCreated: number;
      uploadSuccessRate: number;
      charts: { dailyUploads: { date: string; uploads: number; successRate: number; failureRate: number }[] };
    }>('/metrics/dashboard', token),
  });

  if (isLoading) return <p>Loading dashboard...</p>;

  const stats = [
    { label: 'Total Jobs', value: data?.totalJobs ?? 0 },
    { label: 'Active Jobs', value: data?.activeJobs ?? 0 },
    { label: 'Completed', value: data?.completedJobs ?? 0 },
    { label: 'Failed', value: data?.failedJobs ?? 0 },
    { label: 'Ads Created', value: data?.totalAdsCreated ?? 0 },
    { label: 'Success Rate', value: `${data?.uploadSuccessRate ?? 0}%` },
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold">Dashboard</h1>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{s.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle>Daily Uploads</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.charts.dailyUploads ?? []}>
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="uploads" fill="hsl(var(--primary))" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Success / Failure Rate</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.charts.dailyUploads ?? []}>
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="successRate" stroke="#22c55e" name="Success %" />
                <Line type="monotone" dataKey="failureRate" stroke="#ef4444" name="Failure %" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

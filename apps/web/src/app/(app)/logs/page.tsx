'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { AdminCreditsPanel } from '@/components/credits/admin-credits-panel';

type AuditRow = {
  id: string;
  action: string;
  resource: string;
  resourceId: string | null;
  createdAt: string;
  user?: { email: string };
};

type JobRow = { id: string; name: string; status: string; createdAt: string };

export default function LogsPage() {
  const token = useAuthStore((s) => s.accessToken);
  const isAdmin = useAuthStore((s) => s.user?.roleName === 'ADMIN');

  const { data: audit, isLoading: auditLoading } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () =>
      api.get<{ items: AuditRow[]; total: number }>('/admin/audit-logs?limit=50', token),
    enabled: isAdmin && !!token,
  });

  const { data: jobs, isLoading: jobsLoading } = useQuery({
    queryKey: ['jobs-recent'],
    queryFn: () => api.get<{ items: JobRow[] }>('/jobs?limit=20', token),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Logs</h1>
        <p className="text-muted-foreground mt-1">Audit trail and job-level processing logs</p>
      </div>

      {isAdmin && (
        <>
          <AdminCreditsPanel />
          <Card className="border-border/60">
            <CardHeader>
              <CardTitle className="text-lg">Audit log</CardTitle>
              <CardDescription>Platform actions (admin)</CardDescription>
            </CardHeader>
          <CardContent>
            {auditLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !audit?.items.length ? (
              <p className="text-sm text-muted-foreground">No audit entries.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-auto text-sm font-mono">
                {audit.items.map((row) => (
                  <div key={row.id} className="border-b border-border/40 py-2">
                    <span className="text-muted-foreground">{new Date(row.createdAt).toLocaleString()}</span>
                    {' · '}
                    <Badge variant="outline" className="mr-1">
                      {row.action}
                    </Badge>
                    <span className="text-muted-foreground">
                      {row.resource}
                      {row.resourceId ? `/${row.resourceId}` : ''}
                    </span>
                    {row.user?.email && <span className="text-muted-foreground ml-2">{row.user.email}</span>}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        </>
      )}

      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-lg">Job logs</CardTitle>
          <CardDescription>Open a job to view detailed processing logs and Meta errors</CardDescription>
        </CardHeader>
        <CardContent>
          {jobsLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <ul className="space-y-2">
              {jobs?.items.map((job) => (
                <li key={job.id} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0">
                  <div>
                    <p className="font-medium text-sm">{job.name}</p>
                    <p className="text-xs text-muted-foreground">{new Date(job.createdAt).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="secondary">{job.status}</Badge>
                    <Link href={`/jobs/${job.id}`} className="text-sm text-[#1877F2] hover:underline">
                      View logs
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

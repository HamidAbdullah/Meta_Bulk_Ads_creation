'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, Plus, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useJobProgress } from '@/hooks/use-job-progress';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';

type JobDetail = {
  id: string;
  name: string;
  status: string;
  totalCreatives: number;
  createdAds: number;
  failedAds: number;
  lastError?: string | null;
  campaign?: { name: string; metaCampaignId: string } | null;
  adSet?: { name: string; metaAdSetId: string } | null;
  metaAccount?: { accountName: string | null; metaAccountId: string } | null;
  creativeGroups?: Array<{
    id: string;
    index: number;
    status: string;
    errorMessage?: string | null;
    metaCreative?: { metaCreativeId: string; status: string } | null;
    metaAd?: { metaAdId: string; status: string } | null;
  }>;
  jobLogs?: Array<{
    id: string;
    message: string;
    category?: string | null;
    createdAt: string;
  }>;
};

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();
  const progress = useJobProgress(id);

  const { data: job, isFetching, refetch } = useQuery({
    queryKey: ['job', id],
    queryFn: () => api.get<JobDetail>(`/jobs/${id}`, token),
    enabled: Boolean(token),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status || ['COMPLETED', 'FAILED', 'PARTIALLY_FAILED', 'CANCELLED'].includes(status)) {
        return false;
      }
      return 5000;
    },
    retry: 2,
  });

  const cancel = useMutation({
    mutationFn: () => api.post(`/jobs/${id}/cancel`, undefined, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['job', id] }),
  });

  const retry = useMutation({
    mutationFn: () => api.post(`/jobs/${id}/retry`, undefined, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['job', id] }),
  });

  const p = progress ?? {
    progressPercent: job ? Math.round(((job.createdAds + job.failedAds) / Math.max(job.totalCreatives, 1)) * 100) : 0,
    createdAds: job?.createdAds ?? 0,
    failedAds: job?.failedAds ?? 0,
    remainingAds: (job?.totalCreatives ?? 0) - (job?.createdAds ?? 0) - (job?.failedAds ?? 0),
    uploadSpeed: undefined,
    etaSeconds: undefined,
    status: job?.status,
  };

  const status = job?.status ?? p.status;
  const canCancel =
    status !== 'COMPLETED' && status !== 'CANCELLED' && status !== 'FAILED' && status !== 'PARTIALLY_FAILED';
  const canRetry =
    (status === 'FAILED' ||
      status === 'PARTIALLY_FAILED' ||
      ((job?.failedAds ?? 0) > 0 && status !== 'CANCELLED' && status !== 'COMPLETED')) &&
    (job?.failedAds ?? 0) > 0;

  const isFinished =
    status === 'COMPLETED' ||
    status === 'PARTIALLY_FAILED' ||
    status === 'FAILED' ||
    status === 'CANCELLED';

  const failedGroups = job?.creativeGroups?.filter((g) => g.status === 'FAILED' || g.errorMessage) ?? [];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{job?.name ?? 'Job'}</h1>
          {job?.metaAccount && (
            <p className="text-sm text-muted-foreground mt-1">
              {job.metaAccount.accountName ?? 'Ad account'} · act_{job.metaAccount.metaAccountId}
            </p>
          )}
          {job?.campaign && (
            <p className="text-xs text-muted-foreground font-mono mt-1">
              Campaign ID: {job.campaign.metaCampaignId}
            </p>
          )}
          {job?.adSet && (
            <p className="text-xs text-muted-foreground font-mono">
              Ad set ID: {job.adSet.metaAdSetId}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Queue status</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Status</span>
            <Badge variant={status === 'COMPLETED' ? 'success' : status === 'FAILED' ? 'destructive' : 'secondary'}>
              {p.status ?? job?.status ?? '—'}
            </Badge>
          </div>
          <Progress value={p.progressPercent} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>Created: <strong>{p.createdAds}</strong></div>
            <div>Failed: <strong>{p.failedAds}</strong></div>
            <div>Remaining: <strong>{p.remainingAds}</strong></div>
            <div>Total: <strong>{job?.totalCreatives ?? 0}</strong></div>
            {p.uploadSpeed != null && <div>Speed: {p.uploadSpeed.toFixed(2)} ads/sec</div>}
            {p.etaSeconds != null && <div>ETA: {Math.round(p.etaSeconds / 60)} min</div>}
          </div>
          {job?.lastError && (
            <p className="text-sm text-destructive rounded-md border border-destructive/30 bg-destructive/5 p-3">
              {job.lastError}
            </p>
          )}
          <div className="flex gap-2 flex-wrap items-center pt-2">
            {isFinished ? (
              <>
                <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
                  <Link href="/upload-job?fresh=1">
                    <Plus className="h-4 w-4 mr-2" />
                    Create new
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/dashboard">
                    <LayoutDashboard className="h-4 w-4 mr-2" />
                    Dashboard
                  </Link>
                </Button>
                {canRetry && (
                  <Button variant="outline" onClick={() => retry.mutate()} disabled={retry.isPending}>
                    {retry.isPending ? 'Retrying…' : 'Retry failures'}
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button variant="destructive" onClick={() => cancel.mutate()} disabled={!canCancel || cancel.isPending}>
                  Cancel
                </Button>
                {canRetry && (
                  <Button variant="outline" onClick={() => retry.mutate()} disabled={retry.isPending}>
                    Retry failures
                  </Button>
                )}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {job?.creativeGroups && job.creativeGroups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Creatives &amp; ads</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-80 overflow-auto">
            {job.creativeGroups.map((g) => (
              <div key={g.id} className="text-sm border rounded-md p-3 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">Creative {g.index}</span>
                  <Badge variant={g.status === 'COMPLETED' ? 'success' : g.status === 'FAILED' ? 'destructive' : 'secondary'}>
                    {g.status}
                  </Badge>
                </div>
                {g.metaCreative?.metaCreativeId && (
                  <span className="text-xs text-muted-foreground font-mono">
                    Meta creative: {g.metaCreative.metaCreativeId}
                  </span>
                )}
                {g.metaAd?.metaAdId && (
                  <span className="text-xs text-muted-foreground font-mono">
                    Meta ad: {g.metaAd.metaAdId}
                  </span>
                )}
                {g.errorMessage && <span className="text-xs text-destructive">{g.errorMessage}</span>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {failedGroups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Errors</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-destructive">
            {failedGroups.map((g) => (
              <p key={g.id}>Creative {g.index}: {g.errorMessage ?? 'Failed'}</p>
            ))}
          </CardContent>
        </Card>
      )}

      {job?.jobLogs && job.jobLogs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Logs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 max-h-64 overflow-auto text-xs font-mono">
            {job.jobLogs.map((log) => (
              <div key={log.id} className="border-b py-1">
                <span className="text-muted-foreground">{new Date(log.createdAt).toLocaleTimeString()}</span>
                {log.category && <span className="text-muted-foreground"> [{log.category}]</span>}
                {' '}{log.message}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

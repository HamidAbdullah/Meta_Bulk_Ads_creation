'use client';

import { use } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useJobProgress } from '@/hooks/use-job-progress';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();
  const progress = useJobProgress(id);

  const { data: job } = useQuery({
    queryKey: ['job', id],
    queryFn: () =>
      api.get<{
        id: string;
        name: string;
        status: string;
        totalCreatives: number;
        createdAds: number;
        failedAds: number;
      }>(`/jobs/${id}`, token),
    refetchInterval: 5000,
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

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-3xl font-bold">{job?.name ?? 'Job'}</h1>
      <Card>
        <CardHeader>
          <CardTitle>Real-time Progress</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm">Status: <strong>{p.status ?? job?.status}</strong></p>
          <Progress value={p.progressPercent} />
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>Created: {p.createdAds}</div>
            <div>Failed: {p.failedAds}</div>
            <div>Remaining: {p.remainingAds}</div>
            {p.uploadSpeed != null && <div>Speed: {p.uploadSpeed.toFixed(2)} ads/sec</div>}
            {p.etaSeconds != null && <div>ETA: {Math.round(p.etaSeconds / 60)} min</div>}
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            <Button
              variant="destructive"
              onClick={() => cancel.mutate()}
              disabled={!canCancel || cancel.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="outline"
              onClick={() => retry.mutate()}
              disabled={!canRetry || retry.isPending}
            >
              Retry Failures
            </Button>
            {cancel.isError && (
              <p className="text-sm text-destructive w-full">{(cancel.error as Error).message}</p>
            )}
            {retry.isError && (
              <p className="text-sm text-destructive w-full">{(retry.error as Error).message}</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

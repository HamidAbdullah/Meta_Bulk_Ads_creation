'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, Plus, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useJobProgress } from '@/hooks/use-job-progress';
import { useInvalidateCredits } from '@/hooks/use-credits';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import type { JobCreditStats } from '@bulk-ads/shared';
import { formatCredits } from '@/hooks/use-credits';

type AssetRow = {
  id: string;
  type: string;
  filename: string;
  uploadStatus: string;
  metaImageHash?: string | null;
  metaVideoId?: string | null;
  fileSize?: number | null;
  errorMessage?: string | null;
};

type CreativeGroupRow = {
  id: string;
  index: number | string;
  status: string;
  errorMessage?: string | null;
  assets?: AssetRow[];
  metaCreative?: { metaCreativeId: string; status: string } | null;
  metaAd?: { metaAdId: string; status: string } | null;
};

type JobDetail = {
  id: string;
  name: string;
  status: string;
  mediaType?: string;
  totalCreatives: number;
  createdAds: number;
  failedAds: number;
  lastError?: string | null;
  campaign?: { name: string; metaCampaignId: string } | null;
  adSet?: { name: string; metaAdSetId: string } | null;
  metaAccount?: { accountName: string | null; metaAccountId: string } | null;
  creativeGroups?: CreativeGroupRow[];
  jobLogs?: Array<{
    id: string;
    message: string;
    category?: string | null;
    level?: string | null;
    createdAt: string;
  }>;
};

function formatBytes(n?: number | null) {
  if (n == null || n <= 0) return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function phaseLabel(phase?: string) {
  if (phase === 'UPLOADING_ASSETS') return 'Uploading media to Meta';
  if (phase === 'CREATING_ADS') return 'Creating creatives & ads';
  if (phase === 'DONE') return 'Done';
  return null;
}

function deriveGroupStatus(g: CreativeGroupRow): string {
  if (g.metaAd?.status === 'FAILED' || g.errorMessage) return 'FAILED';
  if (g.metaAd?.metaAdId) return 'DONE';
  if (g.metaCreative?.metaCreativeId) return 'CREATING_AD';
  const assets = g.assets ?? [];
  if (assets.some((a) => a.uploadStatus === 'FAILED')) return 'UPLOAD_FAILED';
  if (assets.some((a) => a.uploadStatus === 'UPLOADING')) return 'UPLOADING';
  if (assets.length > 0 && assets.every((a) => a.uploadStatus === 'UPLOADED')) return 'UPLOADED';
  return g.status;
}

function statusBadgeVariant(status: string): 'success' | 'destructive' | 'secondary' {
  if (status === 'COMPLETED' || status === 'DONE' || status === 'UPLOADED') return 'success';
  if (status === 'FAILED' || status === 'UPLOAD_FAILED') return 'destructive';
  return 'secondary';
}

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();
  const progress = useJobProgress(id);
  const invalidateCredits = useInvalidateCredits();

  const { data: job, isFetching, refetch } = useQuery({
    queryKey: ['job', id],
    queryFn: () => api.get<JobDetail>(`/jobs/${id}`, token),
    enabled: Boolean(token),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status || ['COMPLETED', 'FAILED', 'PARTIALLY_FAILED', 'CANCELLED'].includes(status)) {
        return false;
      }
      return 2000;
    },
    retry: 2,
  });

  const { data: jobCredits } = useQuery({
    queryKey: ['job-credits', id],
    queryFn: () => api.get<JobCreditStats>(`/billing/credits/jobs/${id}`, token),
    enabled: Boolean(token && id),
    refetchInterval: () => {
      const status = job?.status;
      if (!status || ['COMPLETED', 'FAILED', 'PARTIALLY_FAILED', 'CANCELLED'].includes(status)) {
        return false;
      }
      return 4000;
    },
  });

  const cancel = useMutation({
    mutationFn: () => api.post(`/jobs/${id}/cancel`, undefined, token),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['job', id] });
      void qc.invalidateQueries({ queryKey: ['job-credits', id] });
      invalidateCredits();
    },
  });

  const retry = useMutation({
    mutationFn: () => api.post(`/jobs/${id}/retry`, undefined, token),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['job', id] });
      void qc.invalidateQueries({ queryKey: ['job-credits', id] });
      invalidateCredits();
    },
  });

  const assetTotalsFromJob = (() => {
    const assets = job?.creativeGroups?.flatMap((g) => g.assets ?? []) ?? [];
    return {
      totalAssets: assets.length,
      uploadedAssets: assets.filter((a) => a.uploadStatus === 'UPLOADED').length,
      failedAssets: assets.filter((a) => a.uploadStatus === 'FAILED').length,
      uploadingAssets: assets.filter((a) => a.uploadStatus === 'UPLOADING').length,
      pendingAssets: assets.filter((a) => a.uploadStatus === 'PENDING').length,
    };
  })();

  const p = progress ?? {
    progressPercent: job
      ? Math.round(((job.createdAds + job.failedAds) / Math.max(job.totalCreatives, 1)) * 100)
      : 0,
    createdAds: job?.createdAds ?? 0,
    failedAds: job?.failedAds ?? 0,
    remainingAds: (job?.totalCreatives ?? 0) - (job?.createdAds ?? 0) - (job?.failedAds ?? 0),
    uploadSpeed: undefined as number | undefined,
    etaSeconds: undefined as number | undefined,
    status: job?.status,
    phase: undefined as string | undefined,
    totalAssets: assetTotalsFromJob.totalAssets,
    uploadedAssets: assetTotalsFromJob.uploadedAssets,
    failedAssets: assetTotalsFromJob.failedAssets,
    uploadingAssets: assetTotalsFromJob.uploadingAssets,
    pendingAssets: assetTotalsFromJob.pendingAssets,
    uploadProgressPercent:
      assetTotalsFromJob.totalAssets > 0
        ? Math.round(
            ((assetTotalsFromJob.uploadedAssets + assetTotalsFromJob.failedAssets) /
              assetTotalsFromJob.totalAssets) *
              100,
          )
        : undefined,
    adProgressPercent: job
      ? Math.round(((job.createdAds + job.failedAds) / Math.max(job.totalCreatives, 1)) * 100)
      : 0,
  };

  const totalAssets = p.totalAssets ?? assetTotalsFromJob.totalAssets;
  const uploadedAssets = p.uploadedAssets ?? assetTotalsFromJob.uploadedAssets;
  const failedAssets = p.failedAssets ?? assetTotalsFromJob.failedAssets;
  const uploadingAssets = p.uploadingAssets ?? assetTotalsFromJob.uploadingAssets;
  const uploadProgressPercent =
    p.uploadProgressPercent ??
    (totalAssets > 0
      ? Math.round(((uploadedAssets + failedAssets) / totalAssets) * 100)
      : 0);
  const adProgressPercent = p.adProgressPercent ?? p.progressPercent;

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

  const failedGroups =
    job?.creativeGroups?.filter(
      (g) => g.status === 'FAILED' || g.errorMessage || g.assets?.some((a) => a.uploadStatus === 'FAILED'),
    ) ?? [];

  const mediaLabel = job?.mediaType === 'VIDEO' ? 'Videos' : 'Images';
  const phase = phaseLabel(p.phase);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{job?.name ?? 'Job'}</h1>
          {job?.metaAccount && (
            <p className="text-sm text-muted-foreground mt-1">
              {job.metaAccount.accountName ?? 'Ad account'} · act_{job.metaAccount.metaAccountId}
              {job.mediaType ? ` · ${job.mediaType}` : ''}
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
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-muted-foreground">Status</span>
            <Badge variant={status === 'COMPLETED' ? 'success' : status === 'FAILED' ? 'destructive' : 'secondary'}>
              {p.status ?? job?.status ?? '—'}
            </Badge>
            {phase && (
              <span className="text-sm text-muted-foreground">
                {phase}
                {uploadingAssets > 0 ? ` (${uploadingAssets} in flight)` : ''}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>{mediaLabel} → Meta</span>
              <span className="tabular-nums text-muted-foreground">
                {uploadedAssets}/{totalAssets}
                {failedAssets > 0 ? ` · ${failedAssets} failed` : ''}
              </span>
            </div>
            <Progress value={uploadProgressPercent} />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Ads created</span>
              <span className="tabular-nums text-muted-foreground">
                {p.createdAds}/{job?.totalCreatives ?? 0}
                {p.failedAds > 0 ? ` · ${p.failedAds} failed` : ''}
              </span>
            </div>
            <Progress value={adProgressPercent} />
          </div>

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

      {jobCredits ? (
        <Card>
          <CardHeader>
            <CardTitle>Credits</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Estimated</p>
                <p className="text-lg font-semibold tabular-nums">{formatCredits(jobCredits.estimated)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Reserved</p>
                <p className="text-lg font-semibold tabular-nums">{formatCredits(jobCredits.reserved)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Consumed</p>
                <p className="text-lg font-semibold tabular-nums">{formatCredits(jobCredits.consumed)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Refunded</p>
                <p className="text-lg font-semibold tabular-nums">{formatCredits(jobCredits.refunded)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {job?.creativeGroups && job.creativeGroups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Creatives &amp; media uploads</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 max-h-[28rem] overflow-auto">
            {job.creativeGroups.map((g) => {
              const displayStatus = deriveGroupStatus(g);
              return (
                <div key={g.id} className="text-sm border rounded-md p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">Creative {g.index}</span>
                    <Badge variant={statusBadgeVariant(displayStatus)}>{displayStatus}</Badge>
                  </div>
                  {g.assets && g.assets.length > 0 && (
                    <ul className="space-y-1.5 text-xs">
                      {g.assets.map((a) => (
                        <li
                          key={a.id}
                          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded bg-muted/40 px-2 py-1.5"
                        >
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                            {a.type}
                          </Badge>
                          <span className="font-mono truncate max-w-[14rem]" title={a.filename}>
                            {a.filename}
                          </span>
                          <Badge
                            variant={
                              a.uploadStatus === 'UPLOADED'
                                ? 'success'
                                : a.uploadStatus === 'FAILED'
                                  ? 'destructive'
                                  : 'secondary'
                            }
                            className="text-[10px] px-1.5 py-0"
                          >
                            {a.uploadStatus}
                          </Badge>
                          {formatBytes(a.fileSize) && (
                            <span className="text-muted-foreground">{formatBytes(a.fileSize)}</span>
                          )}
                          {a.metaVideoId && (
                            <span className="text-muted-foreground font-mono">vid {a.metaVideoId}</span>
                          )}
                          {a.metaImageHash && !a.metaVideoId && (
                            <span className="text-muted-foreground font-mono">
                              hash {a.metaImageHash.slice(0, 10)}…
                            </span>
                          )}
                          {a.errorMessage && (
                            <span className="text-destructive w-full">{a.errorMessage}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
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
              );
            })}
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
              <div key={g.id}>
                <p>
                  Creative {g.index}: {g.errorMessage ?? 'Failed'}
                </p>
                {g.assets
                  ?.filter((a) => a.uploadStatus === 'FAILED')
                  .map((a) => (
                    <p key={a.id} className="text-xs pl-2">
                      {a.filename}: {a.errorMessage ?? 'Upload failed'}
                    </p>
                  ))}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {job?.jobLogs && job.jobLogs.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>Logs</CardTitle>
            <span className="text-xs text-muted-foreground font-normal">
              Live · newest first · {job.jobLogs.length}
            </span>
          </CardHeader>
          <CardContent className="space-y-1 max-h-80 overflow-auto text-xs font-mono">
            {job.jobLogs.map((log) => (
              <div
                key={log.id}
                className={`border-b py-1 ${log.level === 'ERROR' ? 'text-destructive' : ''}`}
              >
                <span className="text-muted-foreground">{new Date(log.createdAt).toLocaleTimeString()}</span>
                {log.category && <span className="text-muted-foreground"> [{log.category}]</span>}{' '}
                {log.message}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

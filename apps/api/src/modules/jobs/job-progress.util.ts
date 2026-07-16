import { AssetUploadStatus, JobStatus, type PrismaClient } from '@prisma/client';
import type { JobProgressEvent, JobProgressPhase } from '@bulk-ads/shared';

export interface AssetUploadStats {
  totalAssets: number;
  uploadedAssets: number;
  failedAssets: number;
  uploadingAssets: number;
  pendingAssets: number;
}

export function emptyAssetStats(): AssetUploadStats {
  return {
    totalAssets: 0,
    uploadedAssets: 0,
    failedAssets: 0,
    uploadingAssets: 0,
    pendingAssets: 0,
  };
}

export function summarizeAssetStatusCounts(
  rows: Array<{ uploadStatus: AssetUploadStatus; _count: { _all: number } }>,
): AssetUploadStats {
  const stats = emptyAssetStats();
  for (const row of rows) {
    const n = row._count._all;
    stats.totalAssets += n;
    switch (row.uploadStatus) {
      case AssetUploadStatus.UPLOADED:
        stats.uploadedAssets += n;
        break;
      case AssetUploadStatus.FAILED:
        stats.failedAssets += n;
        break;
      case AssetUploadStatus.UPLOADING:
        stats.uploadingAssets += n;
        break;
      case AssetUploadStatus.PENDING:
      default:
        stats.pendingAssets += n;
        break;
    }
  }
  return stats;
}

function resolvePhase(
  status: JobStatus,
  assets: AssetUploadStats | undefined,
  adDone: number,
  adTotal: number,
): JobProgressPhase {
  if (
    status === JobStatus.COMPLETED ||
    status === JobStatus.FAILED ||
    status === JobStatus.PARTIALLY_FAILED ||
    status === JobStatus.CANCELLED
  ) {
    return 'DONE';
  }
  if (assets && assets.totalAssets > 0) {
    const assetsFinished = assets.uploadedAssets + assets.failedAssets;
    if (assets.uploadingAssets > 0 || assetsFinished < assets.totalAssets) {
      return 'UPLOADING_ASSETS';
    }
  }
  if (adDone < adTotal) return 'CREATING_ADS';
  return 'DONE';
}

export function toJobProgress(
  job: {
    id: string;
    status: JobStatus;
    totalCreatives: number;
    createdAds: number;
    failedAds: number;
    startedAt: Date | null;
  },
  assets?: AssetUploadStats,
): JobProgressEvent {
  const remaining = Math.max(0, job.totalCreatives - job.createdAds - job.failedAds);
  const adDone = job.createdAds + job.failedAds;
  const adTotal = Math.max(job.totalCreatives, 1);
  const adProgressPercent =
    job.totalCreatives > 0 ? Math.round((adDone / job.totalCreatives) * 100) : 0;

  const assetDone = assets ? assets.uploadedAssets + assets.failedAssets : 0;
  const uploadProgressPercent =
    assets && assets.totalAssets > 0
      ? Math.round((assetDone / assets.totalAssets) * 100)
      : undefined;

  // While uploading files, weight the bar toward assets so it moves before ads exist.
  let progressPercent = adProgressPercent;
  if (assets && assets.totalAssets > 0) {
    progressPercent = Math.round(uploadProgressPercent! * 0.6 + adProgressPercent * 0.4);
  }

  let uploadSpeed: number | undefined;
  let etaSeconds: number | undefined;
  if (job.startedAt && job.createdAds > 0) {
    const elapsedSec = (Date.now() - job.startedAt.getTime()) / 1000;
    uploadSpeed = job.createdAds / elapsedSec;
    if (uploadSpeed > 0) etaSeconds = Math.round(remaining / uploadSpeed);
  }

  const phase = resolvePhase(job.status, assets, adDone, job.totalCreatives);

  return {
    jobId: job.id,
    status: job.status as JobProgressEvent['status'],
    totalAds: job.totalCreatives,
    createdAds: job.createdAds,
    failedAds: job.failedAds,
    remainingAds: remaining,
    uploadSpeed,
    etaSeconds,
    progressPercent,
    phase,
    ...(assets
      ? {
          totalAssets: assets.totalAssets,
          uploadedAssets: assets.uploadedAssets,
          failedAssets: assets.failedAssets,
          uploadingAssets: assets.uploadingAssets,
          pendingAssets: assets.pendingAssets,
          uploadProgressPercent,
        }
      : {}),
    adProgressPercent,
  };
}

export async function loadJobProgress(
  prisma: Pick<PrismaClient, 'uploadJob' | 'asset'>,
  jobId: string,
): Promise<JobProgressEvent | null> {
  const job = await prisma.uploadJob.findUnique({ where: { id: jobId } });
  if (!job) return null;

  const rows = await prisma.asset.groupBy({
    by: ['uploadStatus'],
    where: { creativeGroup: { uploadJobId: jobId } },
    _count: { _all: true },
  });

  return toJobProgress(job, summarizeAssetStatusCounts(rows));
}

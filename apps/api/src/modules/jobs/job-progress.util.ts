import { JobStatus } from '@prisma/client';
import type { JobProgressEvent } from '@bulk-ads/shared';

export function toJobProgress(job: {
  id: string;
  status: JobStatus;
  totalCreatives: number;
  createdAds: number;
  failedAds: number;
  startedAt: Date | null;
}): JobProgressEvent {
  const remaining = Math.max(0, job.totalCreatives - job.createdAds - job.failedAds);
  const progressPercent =
    job.totalCreatives > 0
      ? Math.round(((job.createdAds + job.failedAds) / job.totalCreatives) * 100)
      : 0;

  let uploadSpeed: number | undefined;
  let etaSeconds: number | undefined;
  if (job.startedAt && job.createdAds > 0) {
    const elapsedSec = (Date.now() - job.startedAt.getTime()) / 1000;
    uploadSpeed = job.createdAds / elapsedSec;
    if (uploadSpeed > 0) etaSeconds = Math.round(remaining / uploadSpeed);
  }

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
  };
}

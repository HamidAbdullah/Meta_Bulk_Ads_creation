/** Queue/worker concurrency — read at module load (after preload-env). */
function intEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const metaQueueConfig = {
  assetUploadConcurrency: intEnv('META_ASSET_UPLOAD_CONCURRENCY', 2),
  creativeConcurrency: intEnv('META_CREATIVE_CONCURRENCY', 2),
  adCreationConcurrency: intEnv('META_AD_CREATION_CONCURRENCY', 3),
  retryConcurrency: intEnv('META_RETRY_CONCURRENCY', 2),
  syncParallel: intEnv('META_SYNC_PARALLEL', 2),
  queueBatchSize: intEnv('META_QUEUE_BATCH_SIZE', 25),
};

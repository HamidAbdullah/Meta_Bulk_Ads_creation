export type DisplayStatus = 'active' | 'paused' | 'draft';

export const DISPLAY_STATUS_TABS = [
  { id: 'all' as const, label: 'All' },
  { id: 'active' as const, label: 'Active' },
  { id: 'paused' as const, label: 'Paused' },
  { id: 'draft' as const, label: 'Drafts' },
];

export type StatusTabId = (typeof DISPLAY_STATUS_TABS)[number]['id'];

export function formatCtaLabel(value: string): string {
  return value
    .trim()
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Campaign row → Active / Paused / Draft */
export function mapCampaignDisplayStatus(
  status: string | null | undefined,
  source?: string | null,
): DisplayStatus {
  const s = (status ?? '').toUpperCase();
  if (s === 'ACTIVE') return 'active';
  if (s === 'PAUSED') {
    return source === 'PLATFORM' ? 'draft' : 'paused';
  }
  if (s === 'ARCHIVED' || s === 'DELETED') return 'paused';
  return 'draft';
}

/** Creative + ad + job publish → Active / Paused / Draft */
export function mapCreativeDisplayStatus(input: {
  creativeStatus: string;
  metaAdStatus?: string | null;
  jobPublishStatus?: string | null;
  jobStatus?: string | null;
}): DisplayStatus {
  const ad = (input.metaAdStatus ?? '').toUpperCase();
  const creative = input.creativeStatus.toUpperCase();
  const publish = (input.jobPublishStatus ?? '').toUpperCase();

  if (ad === 'PUBLISHED' || (ad === 'CREATED' && publish === 'PUBLISH')) return 'active';
  if (creative === 'CREATED' && ad !== 'DRAFT' && ad !== 'FAILED' && publish === 'PUBLISH') {
    return 'active';
  }
  if (ad === 'DRAFT' || publish === 'DRAFT') return 'draft';
  if (creative === 'PENDING' || creative === 'CREATING' || ad === 'PENDING' || ad === 'CREATING') {
    return 'draft';
  }
  if (ad === 'FAILED' || creative === 'FAILED') return 'paused';
  if (input.jobStatus === 'CANCELLED') return 'paused';
  return 'draft';
}

/** Performance segments used across Creatives UI and intelligence APIs */
export type CreativePerformanceSegment =
  | 'winning'
  | 'medium'
  | 'low'
  | 'fatigued'
  | 'unknown';

export const CREATIVE_SEGMENT_LABELS: Record<CreativePerformanceSegment, string> = {
  winning: 'Winning Creatives',
  medium: 'Medium Performers',
  low: 'Low Performers',
  fatigued: 'Fatigued Creatives',
  unknown: 'No Data',
};

export const ALL_CREATIVE_SEGMENTS: CreativePerformanceSegment[] = [
  'winning',
  'medium',
  'low',
  'fatigued',
];

export interface CreativePerformanceInput {
  ctr: number;
  spend: number;
  clicks: number;
  frequency?: number;
  impressions?: number;
}

/**
 * Classify a creative/ad by Meta performance metrics.
 * Thresholds tuned for typical traffic campaigns; unknown when no spend data.
 */
export function classifyCreativePerformance(
  metrics: CreativePerformanceInput | null | undefined,
): CreativePerformanceSegment {
  if (!metrics || (metrics.spend <= 0 && metrics.impressions === 0)) {
    return 'unknown';
  }

  const freq = metrics.frequency ?? 0;
  const ctr = metrics.ctr ?? 0;
  const spend = metrics.spend ?? 0;
  const clicks = metrics.clicks ?? 0;

  if (ctr >= 2.5 && clicks >= 30) return 'winning';
  if (ctr < 1 && freq > 2.5 && spend > 5) return 'fatigued';
  if (ctr < 0.8 && spend > 10) return 'low';
  if (ctr >= 1.2 || (clicks >= 15 && ctr >= 1)) return 'medium';
  if (spend > 0) return 'medium';
  return 'unknown';
}

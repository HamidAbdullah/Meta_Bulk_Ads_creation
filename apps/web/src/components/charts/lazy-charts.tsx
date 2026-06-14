'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

function ChartSkeleton() {
  return <Skeleton className="h-full w-full min-h-[240px] rounded-lg" />;
}

export const LazyLineChart = dynamic(
  () => import('./line-chart').then((m) => m.SpendLineChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

export const LazyBarChart = dynamic(
  () => import('./bar-chart').then((m) => m.UploadBarChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

export const LazyFunnelChart = dynamic(
  () => import('./funnel-chart').then((m) => m.AudienceFunnelChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

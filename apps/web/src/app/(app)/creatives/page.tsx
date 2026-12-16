'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTabs } from '@/components/ui/status-tabs';
import { DisplayStatusBadge } from '@/components/ads/display-status-badge';
import {
  CREATIVE_SEGMENT_LABELS,
  ALL_CREATIVE_SEGMENTS,
  formatCtaLabel,
  mapCreativeDisplayStatus,
  type CreativePerformanceSegment,
  type StatusTabId,
} from '@bulk-ads/shared';
import { ImageIcon, Search, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination, totalPages } from '@/components/ui/pagination';
import { CreativeActionsDialog } from '@/components/creatives/creative-actions-dialog';
import { cn } from '@/lib/utils';

type CreativeRow = {
  id: string;
  index: string;
  status: string;
  segment: CreativePerformanceSegment;
  performance?: { ctr: number; spend: number; clicks: number } | null;
  uploadJob: {
    id: string;
    name: string;
    status: string;
    cta: string;
    publishStatus: string;
    metaAccountId?: string;
  };
  metaCreative?: { status: string; errorMessage: string | null } | null;
  metaAd?: { status: string; errorMessage: string | null } | null;
  assets: { type: string; filename: string; uploadStatus: string }[];
};

const SEGMENT_STYLES: Record<CreativePerformanceSegment, string> = {
  winning: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  medium: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
  low: 'bg-orange-500/15 text-orange-700 dark:text-orange-400',
  fatigued: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
  unknown: 'bg-muted text-muted-foreground',
};

function filterCreatives(items: CreativeRow[], tab: StatusTabId, search: string): CreativeRow[] {
  const q = search.trim().toLowerCase();
  return items.filter((c) => {
    const display = mapCreativeDisplayStatus({
      creativeStatus: c.status,
      metaAdStatus: c.metaAd?.status,
      jobPublishStatus: c.uploadJob.publishStatus,
      jobStatus: c.uploadJob.status,
    });
    if (tab !== 'all' && display !== tab) return false;
    if (
      q &&
      !c.index.includes(q) &&
      !c.uploadJob.name.toLowerCase().includes(q) &&
      !c.uploadJob.cta.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}

function countByTab(items: CreativeRow[]): Partial<Record<StatusTabId, number>> {
  const counts: Partial<Record<StatusTabId, number>> = { all: items.length };
  for (const c of items) {
    const d = mapCreativeDisplayStatus({
      creativeStatus: c.status,
      metaAdStatus: c.metaAd?.status,
      jobPublishStatus: c.uploadJob.publishStatus,
      jobStatus: c.uploadJob.status,
    });
    counts[d] = (counts[d] ?? 0) + 1;
  }
  return counts;
}

const ASSET_LABELS: Record<string, string> = {
  SQUARE: '1:1',
  STORY: '9:16',
  LANDSCAPE: '1.91:1',
};

export default function CreativesPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const [tab, setTab] = useState<StatusTabId>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedSegments, setSelectedSegments] = useState<CreativePerformanceSegment[]>([
    ...ALL_CREATIVE_SEGMENTS,
    'unknown',
  ]);
  const [activeCreative, setActiveCreative] = useState<CreativeRow | null>(null);

  useEffect(() => {
    setPage(1);
  }, [filterAccountId, tab, search, selectedSegments]);

  const segmentsParam = selectedSegments.join(',');

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.creatives(filterAccountId, page, segmentsParam, 'last_7d'),
    queryFn: () =>
      api.get<{ items: CreativeRow[]; total: number; segmentCounts?: Record<string, number> }>(
        withMetaAccountParam('/creatives', filterAccountId, {
          limit: 50,
          page,
          segments: segmentsParam,
          datePreset: 'last_7d',
        }),
        token,
      ),
    enabled: Boolean(token),
    staleTime: 30_000,
  });

  const items = useMemo(() => data?.items ?? [], [data?.items]);
  const pages = totalPages(data?.total ?? 0, 50);
  const counts = useMemo(() => countByTab(items), [items]);
  const filtered = useMemo(() => filterCreatives(items, tab, search), [items, tab, search]);

  const toggleSegment = (segment: CreativePerformanceSegment) => {
    setSelectedSegments((prev) =>
      prev.includes(segment) ? prev.filter((s) => s !== segment) : [...prev, segment],
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <ImageIcon className="h-8 w-8 text-[#1877F2]" />
          Creatives
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {filterAccountId ? filterLabel : 'All ad accounts'} · {data?.total ?? 0} creative groups
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {([...ALL_CREATIVE_SEGMENTS, 'unknown'] as CreativePerformanceSegment[]).map((segment) => {
          const active = selectedSegments.includes(segment);
          return (
            <Button
              key={segment}
              size="sm"
              variant={active ? 'default' : 'outline'}
              className={cn('h-8 gap-1.5', active && 'bg-[#1877F2] hover:bg-[#166fe0]')}
              onClick={() => toggleSegment(segment)}
            >
              {active && <Check className="h-3.5 w-3.5" />}
              {CREATIVE_SEGMENT_LABELS[segment]}
              {data?.segmentCounts?.[segment] != null && (
                <span className="text-[10px] opacity-80">({data.segmentCounts[segment]})</span>
              )}
            </Button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between">
        <StatusTabs value={tab} onChange={setTab} counts={counts} />
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search index, job, CTA..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : !items.length ? (
        <EmptyState
          icon={ImageIcon}
          title="No creatives yet"
          description="This page lists creatives from bulk upload jobs — not your full Meta Ads Library. Run a bulk upload to create and publish ad creatives."
          actionLabel="Start bulk upload"
          actionHref="/upload-job?fresh=1"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No creatives match"
          description="Try another filter or search term."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((c) => {
              const display = mapCreativeDisplayStatus({
                creativeStatus: c.status,
                metaAdStatus: c.metaAd?.status,
                jobPublishStatus: c.uploadJob.publishStatus,
                jobStatus: c.uploadJob.status,
              });
              const err = c.metaAd?.errorMessage ?? c.metaCreative?.errorMessage;
              return (
                <Card
                  key={c.id}
                  className="border-border/60 hover:border-[#1877F2]/30 hover:shadow-md transition-all cursor-pointer"
                  onClick={() => setActiveCreative(c)}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-lg font-mono">#{c.index}</CardTitle>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'text-[10px] font-medium rounded px-2 py-0.5',
                            SEGMENT_STYLES[c.segment],
                          )}
                        >
                          {CREATIVE_SEGMENT_LABELS[c.segment]}
                        </span>
                        <DisplayStatusBadge status={display} />
                      </div>
                    </div>
                    <CardDescription className="line-clamp-1">{c.uploadJob.name}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    {c.performance && c.performance.spend > 0 && (
                      <div className="text-xs text-muted-foreground">
                        CTR {(c.performance.ctr ?? 0).toFixed(2)}% · Spend ${(c.performance.spend ?? 0).toFixed(2)}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {c.assets.map((a) => (
                        <span
                          key={a.type}
                          className="text-[10px] font-medium rounded bg-muted px-2 py-1"
                          title={a.filename}
                        >
                          {ASSET_LABELS[a.type] ?? a.type}
                        </span>
                      ))}
                    </div>
                    <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
                      <span className="text-muted-foreground">CTA · </span>
                      <strong>{formatCtaLabel(c.uploadJob.cta)}</strong>
                    </div>
                    {err && (
                      <p className="text-xs text-destructive line-clamp-2" title={err}>
                        {err}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <Pagination
            page={page}
            totalPages={pages}
            onPageChange={setPage}
            disabled={isFetching}
          />
        </>
      )}

      <CreativeActionsDialog
        open={Boolean(activeCreative)}
        onOpenChange={(open) => !open && setActiveCreative(null)}
        creative={activeCreative}
      />
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTabs } from '@/components/ui/status-tabs';
import { DisplayStatusBadge } from '@/components/ads/display-status-badge';
import { formatCtaLabel, mapCreativeDisplayStatus, type StatusTabId } from '@bulk-ads/shared';
import { ImageIcon, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';

type CreativeRow = {
  id: string;
  index: string;
  status: string;
  uploadJob: {
    id: string;
    name: string;
    status: string;
    cta: string;
    publishStatus: string;
  };
  metaCreative?: { status: string; errorMessage: string | null } | null;
  metaAd?: { status: string; errorMessage: string | null } | null;
  assets: { type: string; filename: string; uploadStatus: string }[];
};

function filterCreatives(
  items: CreativeRow[],
  tab: StatusTabId,
  search: string,
): CreativeRow[] {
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
  const [tab, setTab] = useState<StatusTabId>('all');
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['creatives'],
    queryFn: () =>
      api.get<{ items: CreativeRow[]; total: number }>('/creatives?limit=200', token),
  });

  const items = data?.items ?? [];
  const counts = useMemo(() => countByTab(items), [items]);
  const filtered = useMemo(() => filterCreatives(items, tab, search), [items, tab, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <ImageIcon className="h-8 w-8 text-[#1877F2]" />
          Creatives
        </h1>
        <p className="text-muted-foreground mt-1">
          {data?.total ?? 0} creative groups · Active, Paused, or Drafts
        </p>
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
        <Card className="border-dashed">
          <CardContent className="py-16 text-center">
            <p className="text-muted-foreground mb-4">No creatives yet.</p>
            <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
              <Link href="/upload-job?fresh=1">Start bulk upload</Link>
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground text-sm">
            No creatives match this filter.
          </CardContent>
        </Card>
      ) : (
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
                className="border-border/60 hover:border-[#1877F2]/30 hover:shadow-md transition-all"
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-lg font-mono">#{c.index}</CardTitle>
                    <DisplayStatusBadge status={display} />
                  </div>
                  <CardDescription className="line-clamp-1">{c.uploadJob.name}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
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
                  <Button variant="outline" size="sm" className="w-full" asChild>
                    <Link href={`/jobs/${c.uploadJob.id}`}>View job</Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

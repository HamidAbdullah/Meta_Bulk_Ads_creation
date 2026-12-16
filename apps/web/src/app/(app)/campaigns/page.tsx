'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useSyncCampaigns } from '@/hooks/use-sync-campaigns';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTabs } from '@/components/ui/status-tabs';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination, paginateSlice, totalPages } from '@/components/ui/pagination';
import { DisplayStatusBadge } from '@/components/ads/display-status-badge';
import { mapCampaignDisplayStatus, type StatusTabId } from '@bulk-ads/shared';
import { Megaphone, Plus, RefreshCw, Search } from 'lucide-react';
import { Select } from '@/components/ui/select';

type CampaignRow = {
  id: string;
  name: string;
  status: string;
  objective: string | null;
  source: string;
  budgetStrategy: string | null;
  metaAccount: { accountName: string | null; metaAccountId: string } | null;
  _count: { adSets: number; uploadJobs: number };
};

type SortKey = 'newest' | 'oldest' | 'name';

const PAGE_SIZE = 24;

function filterCampaigns(
  items: CampaignRow[],
  tab: StatusTabId,
  search: string,
  sort: SortKey,
): CampaignRow[] {
  const q = search.trim().toLowerCase();
  let result = items.filter((c) => {
    const display = mapCampaignDisplayStatus(c.status, c.source);
    if (tab !== 'all' && display !== tab) return false;
    if (q && !c.name.toLowerCase().includes(q) && !c.metaAccount?.accountName?.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
  if (sort === 'name') {
    result = [...result].sort((a, b) => a.name.localeCompare(b.name));
  }
  return result;
}

function countByTab(items: CampaignRow[]): Partial<Record<StatusTabId, number>> {
  const counts: Partial<Record<StatusTabId, number>> = { all: items.length };
  for (const c of items) {
    const d = mapCampaignDisplayStatus(c.status, c.source);
    counts[d] = (counts[d] ?? 0) + 1;
  }
  return counts;
}

export default function CampaignsPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel, accounts, accountsLoading } = useAccountFilter();
  const [tab, setTab] = useState<StatusTabId>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('newest');
  const [page, setPage] = useState(1);
  const [syncError, setSyncError] = useState('');
  const autoSyncedFor = useRef<string | null>(null);

  const syncTargetId =
    filterAccountId ?? accounts.find((a) => a.isSelected)?.id ?? accounts[0]?.id ?? null;
  const syncAccountIds = useMemo(
    () => (filterAccountId ? [filterAccountId] : accounts.map((a) => a.id)),
    [filterAccountId, accounts],
  );
  const syncCampaigns = useSyncCampaigns(syncTargetId, syncAccountIds);

  useEffect(() => {
    setPage(1);
  }, [filterAccountId, tab, search, sort]);

  const { data, isLoading, isFetching, isFetched, refetch } = useQuery({
    queryKey: queryKeys.campaigns(filterAccountId),
    queryFn: () =>
      api.get<CampaignRow[]>(withMetaAccountParam('/campaigns', filterAccountId), token),
    enabled: Boolean(token),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (
      !syncAccountIds.length ||
      accountsLoading ||
      !isFetched ||
      data?.length ||
      syncCampaigns.isPending ||
      autoSyncedFor.current === syncAccountIds.join(',')
    ) {
      return;
    }
    autoSyncedFor.current = syncAccountIds.join(',');
    syncCampaigns.mutate(syncAccountIds, {
      onError: (e: Error) => setSyncError(e.message),
      onSuccess: () => setSyncError(''),
    });
  }, [
    syncAccountIds,
    accountsLoading,
    isFetched,
    data?.length,
    syncCampaigns.isPending,
    syncCampaigns,
  ]);

  const sortedData = useMemo(() => {
    const items = data ?? [];
    if (sort === 'oldest') return [...items].reverse();
    return items;
  }, [data, sort]);

  const counts = useMemo(() => countByTab(sortedData), [sortedData]);
  const filtered = useMemo(
    () => filterCampaigns(sortedData, tab, search, sort),
    [sortedData, tab, search, sort],
  );
  const pages = totalPages(filtered.length, PAGE_SIZE);
  const paged = useMemo(
    () => paginateSlice(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Megaphone className="h-8 w-8 text-[#1877F2]" />
            Campaigns
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {filterAccountId ? filterLabel : 'All ad accounts'} · {filtered.length} shown
          </p>
        </div>
        <div className="flex gap-2">
          {syncAccountIds.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={syncCampaigns.isPending}
              onClick={() =>
                syncCampaigns.mutate(syncAccountIds, {
                  onError: (e: Error) => setSyncError(e.message),
                  onSuccess: () => setSyncError(''),
                })
              }
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${syncCampaigns.isPending ? 'animate-spin' : ''}`} />
              {syncCampaigns.isPending ? 'Syncing from Meta…' : 'Sync from Meta'}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
            <Link href="/campaigns/new">
              <Plus className="h-4 w-4 mr-2" />
              Create campaign
            </Link>
          </Button>
        </div>
      </div>

      {syncError && (
        <p className="text-sm text-destructive rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2">
          {syncError}
        </p>
      )}

      <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
        <StatusTabs value={tab} onChange={setTab} counts={counts} />
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 -h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search campaigns…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-10"
            />
          </div>
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="w-full sm:w-36 h-10"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="name">Name</option>
          </Select>
        </div>
      </div>

      {isLoading || syncCampaigns.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : !accounts.length && !accountsLoading ? (
        <EmptyState
          icon={Megaphone}
          title="Connect Meta first"
          description="Link your Meta account and sync ad accounts before campaigns can appear here."
          actionLabel="Connect Meta"
          actionHref="/meta-assets"
        />
      ) : !data?.length ? (
        <EmptyState
          icon={Megaphone}
          title="No campaigns in this workspace"
          description="Campaigns are imported from Meta. Use Sync from Meta to pull your existing campaigns, or create a new one here."
          actionLabel={syncAccountIds.length ? 'Sync from Meta' : undefined}
          onAction={
            syncAccountIds.length
              ? () =>
                  syncCampaigns.mutate(syncAccountIds, {
                    onError: (e: Error) => setSyncError(e.message),
                    onSuccess: () => setSyncError(''),
                  })
              : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No campaigns match"
          description="Try a different status tab, search term, or select another ad account."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paged.map((c) => {
            const display = mapCampaignDisplayStatus(c.status, c.source);
            return (
              <Card
                key={c.id}
                className="border-border/60 hover:border-[#1877F2]/30 hover:shadow-lg transition-all duration-200 group"
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base leading-snug line-clamp-2 group-hover:text-[#1877F2] transition-colors">
                      {c.name}
                    </CardTitle>
                    <DisplayStatusBadge status={display} />
                  </div>
                  <CardDescription className="text-xs truncate">
                    {c.metaAccount?.accountName ?? 'Ad account'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                    {c.objective && (
                      <span className="rounded-md bg-muted px-2 py-0.5 truncate max-w-full">
                        {c.objective.replace('OUTCOME_', '')}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between text-muted-foreground text-xs">
                    <span>{c._count?.adSets ?? 0} ad sets</span>
                    <span>{c._count?.uploadJobs ?? 0} upload jobs</span>
                  </div>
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
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTabs } from '@/components/ui/status-tabs';
import { DisplayStatusBadge } from '@/components/ads/display-status-badge';
import { mapCampaignDisplayStatus, type StatusTabId } from '@bulk-ads/shared';
import { Megaphone, Plus, RefreshCw, Search } from 'lucide-react';

type CampaignRow = {
  id: string;
  name: string;
  status: string;
  objective: string | null;
  source: string;
  budgetStrategy: string | null;
  metaAccount: { accountName: string; metaAccountId: string };
  _count: { adSets: number; uploadJobs: number };
};

function filterCampaigns(
  items: CampaignRow[],
  tab: StatusTabId,
  search: string,
): CampaignRow[] {
  const q = search.trim().toLowerCase();
  return items.filter((c) => {
    const display = mapCampaignDisplayStatus(c.status, c.source);
    if (tab !== 'all' && display !== tab) return false;
    if (q && !c.name.toLowerCase().includes(q) && !c.metaAccount.accountName?.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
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
  const [tab, setTab] = useState<StatusTabId>('all');
  const [search, setSearch] = useState('');

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['platform-campaigns'],
    queryFn: () => api.get<CampaignRow[]>('/campaigns', token),
  });

  const counts = useMemo(() => countByTab(data ?? []), [data]);
  const filtered = useMemo(() => filterCampaigns(data ?? [], tab, search), [data, tab, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Megaphone className="h-8 w-8 text-[#1877F2]" />
            Campaigns
          </h1>
          <p className="text-muted-foreground mt-1">Filter by Active, Paused, or Drafts</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
            <Link href="/campaigns/new">
              <Plus className="h-4 w-4 mr-2" />
              Campaign builder
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between">
        <StatusTabs value={tab} onChange={setTab} counts={counts} />
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search campaigns..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : !data?.length ? (
        <Card className="border-dashed">
          <CardContent className="py-16 text-center">
            <p className="text-muted-foreground mb-4">No campaigns yet.</p>
            <Button asChild variant="outline">
              <Link href="/connect-meta">Connect Meta account</Link>
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground text-sm">
            No campaigns match this filter. Try another tab or clear search.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => {
            const display = mapCampaignDisplayStatus(c.status, c.source);
            return (
              <Card
                key={c.id}
                className="border-border/60 hover:border-[#1877F2]/30 hover:shadow-md transition-all group"
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base leading-snug line-clamp-2 group-hover:text-[#1877F2] transition-colors">
                      {c.name}
                    </CardTitle>
                    <DisplayStatusBadge status={display} />
                  </div>
                  <CardDescription className="text-xs truncate">
                    {c.metaAccount.accountName}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span className="rounded-md bg-muted px-2 py-0.5">{c.source}</span>
                    {c.objective && (
                      <span className="rounded-md bg-muted px-2 py-0.5 truncate max-w-full">
                        {c.objective.replace('OUTCOME_', '')}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{c._count.adSets} ad sets</span>
                    <span>{c._count.uploadJobs} jobs</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground font-mono">Meta: {c.status}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

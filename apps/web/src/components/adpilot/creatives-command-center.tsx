'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageIcon, LayoutGrid, List } from 'lucide-react';
import { toast } from 'sonner';
import type { CreativeIntelCard, CreativesModuleResponse, HealthState } from '@bulk-ads/shared';
import { creativeHealthLabel } from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { api } from '@/lib/api';
import { withMetaAccountParam } from '@/lib/query-keys';
import { useDateFilter } from '@/hooks/use-date-filter';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { toDateFilterQuery, presetToApiPreset } from '@/lib/intelligence-types';
import { HealthBadge } from '@/components/adpilot/health-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { FeatureLockPanel, isFeatureLockedError } from '@/components/credits/feature-lock';
import { CreditCostBadge } from '@/components/credits/credit-cost-badge';

function money(n: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `$${n.toFixed(0)}`;
  }
}

function angleLabel(a: string) {
  return a.replace(/_/g, ' ');
}

function CreativeCard({
  card,
  currency,
  onSelect,
}: {
  card: CreativeIntelCard;
  currency: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="text-left rounded-xl border border-border/60 bg-card/40 overflow-hidden hover:border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="aspect-square bg-muted/50 flex items-center justify-center relative">
        {card.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.thumbnailUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <ImageIcon className="h-10 w-10 text-muted-foreground/50" />
        )}
        <div className="absolute top-2 left-2">
          <HealthBadge state={card.health} variant="creative" />
        </div>
        <Badge className="absolute top-2 right-2 text-[10px]" variant="secondary">
          {card.format}
        </Badge>
      </div>
      <div className="p-3 space-y-1.5">
        <p className="text-sm font-medium line-clamp-2">{card.name}</p>
        <p className="text-[11px] text-muted-foreground capitalize">{angleLabel(card.angle)}</p>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
          <span>{money(card.spend, currency)}</span>
          <span>CTR {card.ctr.toFixed(2)}%</span>
          {card.daysLive != null ? <span>{card.daysLive}d live</span> : null}
          {card.hookRate != null ? <span>Hook {card.hookRate.toFixed(1)}%</span> : null}
        </div>
      </div>
    </button>
  );
}

function SidePanel({
  card,
  currency,
  onClose,
}: {
  card: CreativeIntelCard;
  currency: string;
  onClose: () => void;
}) {
  return (
    <Card className="border-border/60 lg:sticky lg:top-4">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">{card.name}</CardTitle>
          <CardDescription className="capitalize">
            {angleLabel(card.angle)} · {card.format} · {creativeHealthLabel(card.health)}
          </CardDescription>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg border px-3 py-2">
            <p className="text-[11px] text-muted-foreground">Spend</p>
            <p className="font-semibold tabular-nums">{money(card.spend, currency)}</p>
          </div>
          <div className="rounded-lg border px-3 py-2">
            <p className="text-[11px] text-muted-foreground">CTR</p>
            <p className="font-semibold tabular-nums">{card.ctr.toFixed(2)}%</p>
          </div>
          <div className="rounded-lg border px-3 py-2">
            <p className="text-[11px] text-muted-foreground">Frequency</p>
            <p className="font-semibold tabular-nums">{card.frequency.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border px-3 py-2">
            <p className="text-[11px] text-muted-foreground">Hook / hold</p>
            <p className="font-semibold tabular-nums">
              {card.hookRate != null ? `${card.hookRate.toFixed(1)}%` : '—'} /{' '}
              {card.holdRate != null ? `${card.holdRate.toFixed(1)}%` : '—'}
            </p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Fatigue curve and ad-set membership sync in a follow-up. Actions below use Launch /
          Recommendations.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="secondary">
            <Link href="/recommendations?type=pause">Pause everywhere</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/launch">Generate similar brief</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function CreativesCommandCenter() {
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const searchParams = useSearchParams();
  const defaultTab = searchParams.get('tab') ?? 'overall';
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();
  const qc = useQueryClient();
  const [sort, setSort] = useState<'spend' | 'ctr' | 'longevity'>('spend');
  const [healthFilter, setHealthFilter] = useState<HealthState | 'all'>('all');
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const [selected, setSelected] = useState<CreativeIntelCard | null>(null);
  const [pageId, setPageId] = useState('');
  const [pageName, setPageName] = useState('');

  const queryKey = useMemo(
    () => ['adpilot-creatives', filterAccountId ?? 'all', datePreset, dateFilter] as const,
    [filterAccountId, datePreset, dateFilter],
  );

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey,
    enabled: Boolean(token),
    queryFn: () => {
      const params: Record<string, string> = {
        datePreset: presetToApiPreset(datePreset === 'custom' ? 'last_7d' : datePreset),
        ...toDateFilterQuery(dateFilter),
      };
      return api.get<CreativesModuleResponse>(
        withMetaAccountParam('/adpilot/creatives', filterAccountId, params),
        token!,
      );
    },
    retry: (failureCount, err) => !isFeatureLockedError(err) && failureCount < 2,
  });

  const addCompetitor = useMutation({
    mutationFn: () =>
      api.post('/adpilot/creatives/competitors', { pageId, pageName: pageName || pageId }, token!),
    onSuccess: () => {
      toast.success('Competitor added to watchlist');
      setPageId('');
      setPageName('');
      void qc.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeCompetitor = useMutation({
    mutationFn: (id: string) => api.post(`/adpilot/creatives/competitors/${id}/remove`, {}, token!),
    onSuccess: () => {
      toast.success('Removed from watchlist');
      void qc.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = useMemo(() => {
    let list = data?.creatives ?? [];
    if (healthFilter !== 'all') list = list.filter((c) => c.health === healthFilter);
    list = [...list].sort((a, b) => {
      if (sort === 'ctr') return b.ctr - a.ctr;
      if (sort === 'longevity') return (b.daysLive ?? 0) - (a.daysLive ?? 0);
      return b.spend - a.spend;
    });
    return list;
  }, [data?.creatives, healthFilter, sort]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (error && isFeatureLockedError(error)) {
    return (
      <FeatureLockPanel
        feature="creativeAnalysis"
        title="Creatives intel locked"
        description="Upgrade to Pro to unlock creative intelligence and analysis."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Creatives</h1>
            <CreditCostBadge costKey="aiCreativeAnalysis" />
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Gallery-first creative intelligence
            {isFetching ? ' · Updating…' : ''}
          </p>
        </div>
        <DatePresetPicker
          preset={datePreset}
          onPresetChange={setDatePreset}
          filter={dateFilter}
          onFilterChange={setDateFilter}
        />
      </div>

      {!data?.available ? (
        <Alert variant="warning">
          <AlertTitle>Creative data unavailable</AlertTitle>
          <AlertDescription className="space-y-2 mt-1">
            <p>{data?.message ?? 'Connect Meta to load creatives.'}</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Tabs defaultValue={defaultTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="overall">Overall</TabsTrigger>
            <TabsTrigger value="by-angle">By angle</TabsTrigger>
            <TabsTrigger value="by-format">By format</TabsTrigger>
            <TabsTrigger value="competitors">Competitors</TabsTrigger>
          </TabsList>

          <TabsContent value="overall" className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Healthy', value: data.summary.healthy },
                { label: 'Fatiguing', value: data.summary.fatiguing },
                { label: 'Fatigued', value: data.summary.fatigued },
                {
                  label: 'Avg lifespan',
                  value:
                    data.summary.avgLifespanDays != null
                      ? `${data.summary.avgLifespanDays}d`
                      : '—',
                },
              ].map((c) => (
                <Card key={c.label} className="border-border/60">
                  <CardHeader className="pb-2 pt-4 px-4">
                    <CardDescription>{c.label}</CardDescription>
                    <CardTitle className="text-xl tabular-nums">{c.value}</CardTitle>
                  </CardHeader>
                </Card>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
              >
                <option value="spend">Sort: spend</option>
                <option value="ctr">Sort: CTR</option>
                <option value="longevity">Sort: longevity</option>
              </select>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={healthFilter}
                onChange={(e) => setHealthFilter(e.target.value as typeof healthFilter)}
              >
                <option value="all">All health</option>
                <option value="healthy">Healthy</option>
                <option value="needs_attention">Fatiguing</option>
                <option value="broken">Fatigued</option>
              </select>
              <div className="ml-auto flex gap-1">
                <Button
                  size="sm"
                  className="h-9 w-9 p-0"
                  variant={view === 'grid' ? 'secondary' : 'ghost'}
                  onClick={() => setView('grid')}
                  aria-label="Grid view"
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  className="h-9 w-9 p-0"
                  variant={view === 'table' ? 'secondary' : 'ghost'}
                  onClick={() => setView('table')}
                  aria-label="Table view"
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className={cn('grid gap-4', selected ? 'lg:grid-cols-[1fr_320px]' : '')}>
              <div>
                {view === 'grid' ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                    {filtered.map((c) => (
                      <CreativeCard
                        key={c.id}
                        card={c}
                        currency={data.currency}
                        onSelect={() => setSelected(c)}
                      />
                    ))}
                  </div>
                ) : (
                  <Card className="border-border/60 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 px-3">Name</th>
                          <th className="py-2 px-3">Health</th>
                          <th className="py-2 px-3">Angle</th>
                          <th className="py-2 px-3">Spend</th>
                          <th className="py-2 px-3">CTR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((c) => (
                          <tr
                            key={c.id}
                            className="border-b border-border/40 cursor-pointer hover:bg-muted/40"
                            onClick={() => setSelected(c)}
                          >
                            <td className="py-2 px-3 font-medium">{c.name}</td>
                            <td className="py-2 px-3">
                              <HealthBadge state={c.health} variant="creative" />
                            </td>
                            <td className="py-2 px-3 capitalize">{angleLabel(c.angle)}</td>
                            <td className="py-2 px-3 tabular-nums">
                              {money(c.spend, data.currency)}
                            </td>
                            <td className="py-2 px-3 tabular-nums">{c.ctr.toFixed(2)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                )}
                {filtered.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">
                    No creatives match this filter.
                  </p>
                ) : null}
              </div>
              {selected ? (
                <SidePanel
                  card={selected}
                  currency={data.currency}
                  onClose={() => setSelected(null)}
                />
              ) : null}
            </div>

            {data.insight ? (
              <Card className="border-border/60 bg-muted/30">
                <CardContent className="flex flex-col sm:flex-row sm:items-center gap-3 py-4">
                  <p className="text-sm flex-1">{data.insight.summary}</p>
                  {data.insight.href ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={data.insight.href}>
                        {data.insight.hrefLabel ?? 'Open'}
                      </Link>
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          <TabsContent value="by-angle" className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.byAngle.map((a) => (
                <Card key={a.angle} className="border-border/60">
                  <CardHeader>
                    <CardTitle className="text-base capitalize">{angleLabel(a.angle)}</CardTitle>
                    <CardDescription>
                      {a.count} creatives · avg spend {money(a.avgSpend, data.currency)}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="by-format" className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.byFormat.map((f) => (
                <Card key={f.format} className="border-border/60">
                  <CardHeader>
                    <CardTitle className="text-base capitalize">{f.format}</CardTitle>
                    <CardDescription>
                      {f.count} creatives · avg spend {money(f.avgSpend, data.currency)}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="competitors" className="space-y-4">
            <Card className="border-border/60">
              <CardHeader>
                <CardTitle className="text-base">Competitor watchlist</CardTitle>
                <CardDescription>
                  Longevity signals only — the product never fabricates competitor ROAS.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    placeholder="Facebook Page ID"
                    value={pageId}
                    onChange={(e) => setPageId(e.target.value)}
                  />
                  <Input
                    placeholder="Page name"
                    value={pageName}
                    onChange={(e) => setPageName(e.target.value)}
                  />
                  <Button
                    disabled={!pageId.trim() || addCompetitor.isPending}
                    onClick={() => addCompetitor.mutate()}
                  >
                    Add
                  </Button>
                </div>
                <ul className="space-y-2">
                  {data.competitors.watchlist.map((w) => (
                    <li
                      key={w.id}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium">{w.pageName}</p>
                        <p className="text-xs text-muted-foreground">{w.pageId}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removeCompetitor.mutate(w.id)}
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                  {data.competitors.watchlist.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No competitors watched yet.</p>
                  ) : null}
                </ul>
              </CardContent>
            </Card>
            {data.competitors.insight ? (
              <Card className="border-border/60 bg-muted/30">
                <CardContent className="py-4 text-sm">{data.competitors.insight.summary}</CardContent>
              </Card>
            ) : null}
          </TabsContent>
        </Tabs>
      )}

      <p className="text-xs text-muted-foreground">
        Legacy leaderboard:{' '}
        <Link href="/creative-intelligence" className="underline underline-offset-2">
          /creative-intelligence
        </Link>
      </p>
    </div>
  );
}

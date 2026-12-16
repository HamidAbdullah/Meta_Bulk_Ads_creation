'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { api } from '@/lib/api';
import { withMetaAccountParam } from '@/lib/query-keys';
import { HealthScoreCard } from '@/components/adpilot/health-score-card';
import { TrendKpiCard } from '@/components/adpilot/trend-kpi-card';
import { EvidenceRow } from '@/components/adpilot/evidence-row';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { FeatureLockPanel, isFeatureLockedError } from '@/components/credits/feature-lock';
import { CreditIcon, formatCreditRatio } from '@/components/credits/credit-icon';
import { useCreditsSummary, formatCredits } from '@/hooks/use-credits';
import { Badge } from '@/components/ui/badge';
import type { AccountHealthScore, EvidenceRowData, HomeKpiCard, RecommendationCardData } from '@bulk-ads/shared';

type HomeResponse = {
  available: boolean;
  message?: string;
  health: AccountHealthScore;
  kpis: HomeKpiCard[];
  needsAttention: EvidenceRowData[];
  todaysRecommendations: RecommendationCardData[];
  maturingWindow?: boolean;
  economicsConfigured?: boolean;
  storeConnected?: boolean;
  metaAccountName?: string;
  datePreset?: string;
};

export function HomeCommandCenter() {
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const qc = useQueryClient();
  const [greeting] = useState(() => {
    const h = new Date().getHours();
    // 5–11 morning, 12–16 afternoon, 17–4 evening/night (avoids "morning" at midnight)
    if (h >= 5 && h < 12) return 'Good morning';
    if (h >= 12 && h < 17) return 'Good afternoon';
    return 'Good evening';
  });

  const homeKey = useMemo(
    () => ['adpilot-home', filterAccountId ?? 'all', 'last_7d'] as const,
    [filterAccountId],
  );

  const { data, isLoading, error } = useQuery({
    queryKey: homeKey,
    enabled: Boolean(token),
    queryFn: () =>
      api.get<HomeResponse>(
        withMetaAccountParam('/adpilot/home', filterAccountId, { datePreset: 'last_7d' }),
        token!,
      ),
  });

  const approve = useMutation({
    mutationFn: (id: string) => api.post(`/adpilot/recommendations/${id}/approve`, {}, token!),
    onSuccess: () => {
      toast.success('Recommendation approved');
      void qc.invalidateQueries({ queryKey: homeKey });
      void qc.invalidateQueries({ queryKey: ['adpilot-recommendations'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dismiss = useMutation({
    mutationFn: (id: string) => api.post(`/adpilot/recommendations/${id}/dismiss`, {}, token!),
    onSuccess: () => {
      toast.success('Dismissed');
      void qc.invalidateQueries({ queryKey: homeKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const credits = useCreditsSummary();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <Skeleton className="h-32" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error && isFeatureLockedError(error)) {
    return (
      <FeatureLockPanel
        feature="adpilotHomeLite"
        title="AdPilot Home is locked"
        description="Upgrade to Starter or higher to unlock the daily command center."
      />
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted-foreground">
          Could not load Home. {(error as Error)?.message ?? 'Unknown error'}
        </CardContent>
      </Card>
    );
  }

  const watchdogFirst = [...data.needsAttention].sort((a, b) => {
    if (a.source === 'watchdog' && b.source !== 'watchdog') return -1;
    if (b.source === 'watchdog' && a.source !== 'watchdog') return 1;
    return 0;
  });
  const heroRecommendations = data.todaysRecommendations.slice(0, 3);

  return (
    <div className="space-y-6">
      {credits.data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Remaining',
              value: formatCreditRatio(credits.data.available, credits.data.monthlyGrant),
            },
            {
              label: 'Used today',
              value: formatCreditRatio(
                credits.data.dailyUsage.find(
                  (d) => d.date === new Date().toISOString().slice(0, 10),
                )?.used ?? 0,
                credits.data.monthlyGrant,
              ),
            },
            {
              label: 'Used this month',
              value: formatCreditRatio(credits.data.usedThisPeriod, credits.data.monthlyGrant),
            },
            {
              label: 'Est. capacity left',
              value: `${formatCredits(credits.data.estimatedRemainingAds.image)} img · ${formatCredits(credits.data.estimatedRemainingAds.video)} vid`,
            },
          ].map((kpi) => (
            <Card key={kpi.label}>
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <CreditIcon className="h-3.5 w-3.5 text-[#1877F2]" />
                  {kpi.label}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-semibold tabular-nums truncate">
                {kpi.value}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {credits.data?.topConsumingActions?.length ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Top credit-consuming actions</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {credits.data.topConsumingActions.slice(0, 5).map((a) => (
              <Badge key={a.action} variant="outline" className="tabular-nums gap-1">
                <CreditIcon className="h-3 w-3 text-[#1877F2]" />
                {a.action}: {formatCredits(a.credits)}
              </Badge>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-[#1877F2]/10 via-background to-violet-500/10 p-4 sm:p-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">{greeting}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                {data.metaAccountName ? `${data.metaAccountName} · ` : ''}
                Last 7 days
                {data.maturingWindow ? ' · recent days still maturing' : ''}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/60 bg-background/80 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Health score</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{data.health.score}</p>
                <p className="mt-1 text-sm capitalize text-muted-foreground">
                  {data.health.state.replace(/_/g, ' ')}
                </p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/80 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Attention items</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{watchdogFirst.length}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {watchdogFirst.length === 0 ? 'No blockers right now' : 'Signals to review today'}
                </p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/80 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Recommendations</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{data.todaysRecommendations.length}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.todaysRecommendations.length === 0 ? 'Nothing pending' : 'Ready for review'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex w-full max-w-full flex-col gap-3 xl:w-[22rem] xl:shrink-0">
            <div className="flex flex-col gap-2 sm:flex-row xl:flex-col">
              <Button asChild variant="outline" className="w-full sm:flex-1 xl:w-full">
                <Link href="/settings?tab=economics">Economics</Link>
              </Button>
              <Button asChild className="w-full bg-[#1877F2] hover:bg-[#166fe0] sm:flex-1 xl:w-full">
                <Link href="/launch">Launch</Link>
              </Button>
            </div>
            <div className="rounded-xl border border-border/60 bg-background/80 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Today&apos;s focus</p>
              {heroRecommendations.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  No pending recommendations. Use Launch to publish new creatives or open Recommendations to review account changes.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {heroRecommendations.map((rec) => (
                    <div key={rec.id} className="rounded-lg border border-border/60 bg-card/70 px-3 py-2">
                      <p className="text-sm font-medium leading-snug">{rec.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{rec.evidence}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(260px,300px)_1fr]">
        <div className="min-w-0">
          <HealthScoreCard health={data.health} href="/recommendations" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-5">
          {data.kpis.map((kpi) => (
            <TrendKpiCard key={kpi.key} kpi={kpi} />
          ))}
        </div>
      </div>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card className="border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Needs attention</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {watchdogFirst.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">Nothing urgent — account looks clear.</p>
            ) : (
              watchdogFirst.map((row) => <EvidenceRow key={row.id} row={row} />)
            )}
          </CardContent>
        </Card>

        <Card className="border-border/70">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">Today&apos;s recommendations</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/recommendations">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.todaysRecommendations.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">No pending recommendations yet.</p>
            ) : (
              data.todaysRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col gap-3 rounded-lg border border-border/70 px-4 py-3 md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium">{rec.title}</p>
                    <p className="text-xs text-muted-foreground">{rec.evidence}</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row md:shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={dismiss.isPending}
                      onClick={() => dismiss.mutate(rec.id)}
                    >
                      Dismiss
                    </Button>
                    <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(rec.id)}>
                      Approve
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

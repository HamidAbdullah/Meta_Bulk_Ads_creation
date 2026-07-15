'use client';

import { useState, memo } from 'react';
import Link from 'next/link';
import { Trophy, AlertTriangle, TrendingUp, Palette } from 'lucide-react';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useCreativeIntelQuery } from '@/hooks/use-intelligence-queries';
import { useDateFilter } from '@/hooks/use-date-filter';
import { formatCompact, formatSpend } from '@/lib/intelligence-types';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';

const CATEGORY_STYLES: Record<string, string> = {
  winning: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  scaling: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  stable: 'bg-muted text-muted-foreground',
  fatigued: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  underperforming: 'bg-red-500/10 text-red-700 dark:text-red-400',
};

const LeaderboardCard = memo(function LeaderboardCard({
  title,
  name,
  metric,
  icon: Icon,
  variant,
}: {
  title: string;
  name?: string;
  metric?: string;
  icon: typeof Trophy;
  variant: 'success' | 'warning' | 'info';
}) {
  const border =
    variant === 'success'
      ? 'border-emerald-500/30'
      : variant === 'warning'
        ? 'border-amber-500/30'
        : 'border-blue-500/30';
  return (
    <Card className={cn('border shadow-sm', border)}>
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start gap-3">
          <Icon className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{title}</p>
            <p className="font-semibold truncate mt-1">{name ?? '—'}</p>
            {metric ? <p className="text-sm text-muted-foreground tabular-nums mt-0.5">{metric}</p> : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
});

export default function CreativeIntelligencePage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();
  const [rankBy, setRankBy] = useState<'spend' | 'ctr'>('spend');

  const { data, isLoading, isFetching } = useCreativeIntelQuery(token, filterAccountId, dateFilter);

  const ranked =
    data?.available && rankBy === 'ctr'
      ? [...data.creatives].sort((a, b) => b.ctr - a.ctr)
      : data?.available
        ? [...data.creatives].sort((a, b) => b.spend - a.spend)
        : [];

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2">
            <Palette className="h-7 w-7 text-[#1877F2]" />
            Creative Intelligence
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filterLabel}
            {isFetching && !isLoading ? ' · Updating…' : ''}
          </p>
        </div>
        <DatePresetPicker
          preset={datePreset}
          onPresetChange={setDatePreset}
          filter={dateFilter}
          onFilterChange={setDateFilter}
        />
      </div>

      {data && !data.available && (
        <Alert variant="warning">
          <AlertTitle>Creative data unavailable</AlertTitle>
          <AlertDescription className="space-y-2 mt-1">
            <p>{data.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div className="grid sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : data?.available ? (
        <>
          {data.note ? (
            <Alert>
              <AlertDescription>{data.note}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid sm:grid-cols-3 gap-3 sm:gap-4">
            <LeaderboardCard
              title="Top revenue driver"
              name={data.leaderboard.topRevenueDriver?.name}
              metric={
                data.leaderboard.topRevenueDriver
                  ? formatSpend(data.leaderboard.topRevenueDriver.spend, data.currency)
                  : undefined
              }
              icon={Trophy}
              variant="success"
            />
            <LeaderboardCard
              title="Top scaling creative"
              name={data.leaderboard.topScalingCreative?.name}
              metric={
                data.leaderboard.topScalingCreative
                  ? `${data.leaderboard.topScalingCreative.ctr.toFixed(2)}% CTR`
                  : undefined
              }
              icon={TrendingUp}
              variant="info"
            />
            <LeaderboardCard
              title="Most fatigued"
              name={data.leaderboard.mostFatigued?.name}
              metric={
                data.leaderboard.mostFatigued
                  ? `${data.leaderboard.mostFatigued.ctr.toFixed(2)}% CTR`
                  : undefined
              }
              icon={AlertTriangle}
              variant="warning"
            />
          </div>

          <Card className="border-border/60 shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base">Creative leaderboard</CardTitle>
                <CardDescription>Campaign-level performance proxy</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={rankBy === 'spend' ? 'default' : 'outline'}
                  className={rankBy === 'spend' ? 'bg-[#1877F2] hover:bg-[#166fe0]' : ''}
                  onClick={() => setRankBy('spend')}
                >
                  By spend
                </Button>
                <Button
                  size="sm"
                  variant={rankBy === 'ctr' ? 'default' : 'outline'}
                  className={rankBy === 'ctr' ? 'bg-[#1877F2] hover:bg-[#166fe0]' : ''}
                  onClick={() => setRankBy('ctr')}
                >
                  By CTR
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {ranked.slice(0, 12).map((c, i) => (
                <div
                  key={c.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 rounded-lg border border-border/50 px-4 py-3"
                >
                  <span className="text-xs font-mono text-muted-foreground w-6">#{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{c.name}</p>
                    <div className="flex flex-wrap gap-2 mt-1">
                      <Badge className={cn('text-[10px]', CATEGORY_STYLES[c.category] ?? '')}>
                        {c.category}
                      </Badge>
                      {c.signals.map((s) => (
                        <Badge key={s} variant="outline" className="text-[10px]">
                          {s.replace(/_/g, ' ')}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground sm:text-right">
                    <span>{formatSpend(c.spend, data.currency)}</span>
                    <span>{c.ctr.toFixed(2)}% CTR</span>
                    <span>{formatCompact(c.impressions)} imp</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {(['winning', 'scaling', 'stable', 'fatigued', 'underperforming'] as const).map((cat) => {
              const items = (data.grouped[cat] as typeof data.creatives) ?? [];
              return (
                <Card key={cat} className="border-border/60 shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm capitalize">{cat}</CardTitle>
                    <CardDescription>{items.length} campaigns</CardDescription>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground space-y-1">
                    {items.slice(0, 3).map((c) => (
                      <p key={c.id} className="truncate">
                        {c.name}
                      </p>
                    ))}
                    {items.length === 0 ? <p>None</p> : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

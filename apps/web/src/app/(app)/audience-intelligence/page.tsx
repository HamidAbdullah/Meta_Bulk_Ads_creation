'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Users, Sparkles } from 'lucide-react';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useAudienceQuery } from '@/hooks/use-intelligence-queries';
import { useDateFilter } from '@/hooks/use-date-filter';
import { formatCompact } from '@/lib/intelligence-types';
import { DatePresetPicker } from '@/components/intelligence/date-preset-picker';
import { AiDailyBriefing } from '@/components/intelligence/ai-briefing';
import { LazyFunnelChart } from '@/components/charts/lazy-charts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthStore } from '@/stores/auth-store';

export default function AudienceIntelligencePage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const { datePreset, dateFilter, setDatePreset, setDateFilter } = useDateFilter();

  const { data, isLoading, isFetching } = useAudienceQuery(token, filterAccountId, dateFilter);

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Audience Intelligence</h1>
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
          <AlertTitle>Audience data unavailable</AlertTitle>
          <AlertDescription className="space-y-2 mt-1">
            <p>{data.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/meta-assets">Connect Meta</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : data?.available ? (
        <>
          <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
            <Card className="border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">Audience funnel</CardTitle>
                <CardDescription>Available stages from Meta + Page data</CardDescription>
              </CardHeader>
              <CardContent className="h-64 sm:h-80">
                <LazyFunnelChart stages={data.funnel} />
              </CardContent>
            </Card>

            <Card className="border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Audience categories
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.categories.map((cat) => (
                  <div
                    key={cat.name}
                    className="flex items-center justify-between rounded-lg border border-border/50 px-4 py-3"
                  >
                    <div>
                      <p className="font-medium text-sm">{cat.name}</p>
                      <p className="text-xs text-muted-foreground">{cat.description}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold tabular-nums">{formatCompact(cat.size)}</p>
                      {cat.requiresPixel ? (
                        <Badge variant="secondary" className="text-[10px] mt-1">
                          Pixel
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Audience aging</CardTitle>
              <CardDescription>Retargeting window estimates</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-3">
                {data.agingWindows.map((w) => (
                  <div
                    key={w.days}
                    className="rounded-lg border border-border/50 p-3 text-center"
                  >
                    <p className="text-xs text-muted-foreground">{w.label}</p>
                    <p className="text-lg font-bold tabular-nums mt-1">{formatCompact(w.warmAudience)}</p>
                    <p className="text-[10px] text-muted-foreground">warm</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Demographics</CardTitle>
              <CardDescription>Requires Meta breakdown sync — coming soon</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm text-muted-foreground">
              {['Age', 'Gender', 'Country', 'City', 'Device', 'Placement'].map((d) => (
                <div key={d} className="rounded-lg border border-dashed border-border/60 px-3 py-2">
                  {d} — pending
                </div>
              ))}
            </CardContent>
          </Card>

          {data.aiInsights.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#1877F2]" />
                <h2 className="text-lg font-semibold">AI retargeting insights</h2>
              </div>
              <AiDailyBriefing items={data.aiInsights} provider={data.provider} />
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { api } from '@/lib/api';
import { withMetaAccountParam } from '@/lib/query-keys';
import { EvidenceRow } from '@/components/adpilot/evidence-row';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { EvidenceRowData } from '@bulk-ads/shared';
import { FeatureLockPanel, isFeatureLockedError } from '@/components/credits/feature-lock';

export default function PulsePage() {
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const [showLow, setShowLow] = useState(false);

  const pulse = useQuery({
    queryKey: ['adpilot-pulse', filterAccountId],
    enabled: Boolean(token),
    queryFn: () =>
      api.get<{
        affectsYou: Array<{
          id: string;
          title: string;
          summary: string;
          impactSummary: string | null;
          actionHref: string | null;
          publishedAt: string;
        }>;
        worthWatching: Array<{
          id: string;
          title: string;
          summary: string;
          impactSummary: string | null;
          actionHref: string | null;
        }>;
        lowCollapsed: Array<{ id: string; title: string; summary: string }>;
        slackConnected: boolean;
      }>(withMetaAccountParam('/adpilot/pulse', filterAccountId), token!),
    retry: (failureCount, err) => !isFeatureLockedError(err) && failureCount < 2,
  });

  const watchdog = useQuery({
    queryKey: ['adpilot-watchdog', filterAccountId],
    enabled: Boolean(token),
    queryFn: () =>
      api.get<{
        settings: Array<{
          id: string;
          settingKey: string;
          intendedValue: string;
          currentValue: string | null;
          drifted: boolean;
          entityType: string;
          entityMetaId: string;
        }>;
        driftedCount: number;
        note: string;
      }>(withMetaAccountParam('/adpilot/watchdog', filterAccountId), token!),
  });

  const affectsRows: EvidenceRowData[] = (pulse.data?.affectsYou ?? []).map((i) => ({
    id: i.id,
    title: i.title,
    evidence: i.impactSummary ?? i.summary,
    actionLabel: 'Open action',
    actionHref: i.actionHref ?? '/recommendations',
    severity: 'broken',
    source: 'pulse',
  }));

  if (pulse.error && isFeatureLockedError(pulse.error)) {
    return (
      <FeatureLockPanel
        feature="adpilot"
        title="Pulse locked"
        description="Upgrade to Pro to unlock Meta Pulse and Advantage+ Watchdog."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Pulse</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Meta updates filtered through your account — plus the Advantage+ AI Watchdog.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            Affects you
            <Badge variant="outline">{pulse.data?.affectsYou.length ?? 0}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {affectsRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No high-impact updates right now.</p>
          ) : (
            affectsRows.map((row) => <EvidenceRow key={row.id} row={row} />)
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Worth watching</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(pulse.data?.worthWatching ?? []).map((i) => (
            <div key={i.id} className="rounded-lg border border-border/70 px-4 py-3">
              <p className="text-sm font-medium">{i.title}</p>
              <p className="text-xs text-muted-foreground mt-1">{i.impactSummary ?? i.summary}</p>
              {i.actionHref ? (
                <Button asChild size="sm" variant="ghost" className="px-0 h-auto mt-1 text-[#1877F2]">
                  <Link href={i.actionHref}>Related action</Link>
                </Button>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between">
          <CardTitle className="text-base">Low relevance</CardTitle>
          <Button size="sm" variant="ghost" onClick={() => setShowLow((v) => !v)}>
            {showLow ? 'Collapse' : `Show ${pulse.data?.lowCollapsed.length ?? 0}`}
          </Button>
        </CardHeader>
        {showLow ? (
          <CardContent className="space-y-2">
            {(pulse.data?.lowCollapsed ?? []).map((i) => (
              <p key={i.id} className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{i.title}</span> — {i.summary}
              </p>
            ))}
          </CardContent>
        ) : null}
      </Card>

      <Card className="border-amber-500/30">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Advantage+ AI Watchdog
            {watchdog.data?.driftedCount ? (
              <Badge className="ml-2" variant="outline">
                {watchdog.data.driftedCount} drifted
              </Badge>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">{watchdog.data?.note}</p>
          {(watchdog.data?.settings ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No locked settings yet. After Meta sync, intended Advantage+ states will appear here.
              Connect via Settings → Integrations to enable continuous monitoring.
            </p>
          ) : (
            watchdog.data!.settings.map((s) => (
              <div
                key={s.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
              >
                <div>
                  <p className="font-medium">{s.settingKey}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.entityType} {s.entityMetaId} · intended {s.intendedValue} · current{' '}
                    {s.currentValue ?? '—'}
                  </p>
                </div>
                {s.drifted ? <Badge variant="destructive">Drifted</Badge> : <Badge variant="outline">OK</Badge>}
              </div>
            ))
          )}
          <Button asChild size="sm" variant="outline">
            <Link href="/settings?tab=integrations">Slack + integrations</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

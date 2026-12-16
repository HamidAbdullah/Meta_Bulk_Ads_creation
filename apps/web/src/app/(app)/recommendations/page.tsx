'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { api } from '@/lib/api';
import { withMetaAccountParam } from '@/lib/query-keys';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { FeatureLockPanel, isFeatureLockedError } from '@/components/credits/feature-lock';
import { CreditCostBadge } from '@/components/credits/credit-cost-badge';
import type { RecommendationCardData } from '@bulk-ads/shared';

const TYPES = ['all', 'scale', 'pause', 'refresh', 'fix'] as const;

export default function RecommendationsPage() {
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const qc = useQueryClient();
  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [type, setType] = useState<(typeof TYPES)[number]>('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['adpilot-recommendations', tab, type, filterAccountId],
    enabled: Boolean(token),
    queryFn: () =>
      api.get<{
        items: RecommendationCardData[];
        estimatedMonthlyImpactUsd: number | null;
      }>(
        withMetaAccountParam('/adpilot/recommendations', filterAccountId, {
          status: tab,
          ...(type !== 'all' ? { type } : {}),
        }),
        token!,
      ),
    retry: (failureCount, err) => !isFeatureLockedError(err) && failureCount < 2,
  });

  const approve = useMutation({
    mutationFn: (id: string) => api.post(`/adpilot/recommendations/${id}/approve`, {}, token!),
    onSuccess: () => {
      toast.success('Approved');
      void qc.invalidateQueries({ queryKey: ['adpilot-recommendations'] });
      void qc.invalidateQueries({ queryKey: ['adpilot-home'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const dismiss = useMutation({
    mutationFn: (id: string) => api.post(`/adpilot/recommendations/${id}/dismiss`, {}, token!),
    onSuccess: () => {
      toast.success('Dismissed');
      void qc.invalidateQueries({ queryKey: ['adpilot-recommendations'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rollback = useMutation({
    mutationFn: (id: string) => api.post(`/adpilot/recommendations/${id}/rollback`, {}, token!),
    onSuccess: () => {
      toast.success('Rolled back');
      void qc.invalidateQueries({ queryKey: ['adpilot-recommendations'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (error && isFeatureLockedError(error)) {
    return (
      <FeatureLockPanel
        feature="recommendations"
        title="Recommendations locked"
        description="Upgrade to Pro to unlock evidence-backed AI recommendations."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Recommendations</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Evidence-backed actions with Why · Change · Risk. Auto-apply is off by default.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CreditCostBadge costKey="aiRecommendationBatch" />
          {tab === 'pending' && data?.estimatedMonthlyImpactUsd != null ? (
            <p className="text-sm font-medium">
              Est. monthly impact:{' '}
              <span className="tabular-nums">${data.estimatedMonthlyImpactUsd.toLocaleString()}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['pending', 'history'] as const).map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? 'default' : 'outline'}
            onClick={() => setTab(t)}
            className="capitalize"
          >
            {t}
          </Button>
        ))}
        {tab === 'pending'
          ? TYPES.map((t) => (
              <Button
                key={t}
                size="sm"
                variant={type === t ? 'secondary' : 'ghost'}
                onClick={() => setType(t)}
                className="capitalize"
              >
                {t}
              </Button>
            ))
          : null}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="space-y-3">
          {(data?.items ?? []).map((rec) => {
            const open = expanded === rec.id;
            return (
              <Card key={rec.id} className="border-border/70">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="capitalize">
                          {rec.type}
                        </Badge>
                        <Badge variant="outline" className="capitalize">
                          {rec.status}
                        </Badge>
                      </div>
                      <CardTitle className="text-base">{rec.title}</CardTitle>
                      <p className="text-xs text-muted-foreground">{rec.evidence}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setExpanded(open ? null : rec.id)}>
                      {open ? 'Hide' : 'Why / Change / Risk'}
                    </Button>
                  </div>
                </CardHeader>
                {open ? (
                  <CardContent className="space-y-3 text-sm border-t border-border/60 pt-4">
                    <div>
                      <p className="text-xs font-semibold uppercase text-muted-foreground">Why</p>
                      <p>{rec.why}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase text-muted-foreground">Change</p>
                      <p>{rec.change}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase text-muted-foreground">Risk</p>
                      <p>
                        {rec.riskLevel.toUpperCase()} · {rec.riskNotes}
                        {rec.resetsLearning ? ' · May reset learning phase' : ''}
                        {rec.reversible ? ' · Reversible' : ' · Not reversible'}
                      </p>
                    </div>
                  </CardContent>
                ) : null}
                <CardContent className={cn('flex flex-wrap gap-2', open ? 'pt-0' : '')}>
                  {tab === 'pending' ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => dismiss.mutate(rec.id)}>
                        Dismiss
                      </Button>
                      <Button size="sm" onClick={() => approve.mutate(rec.id)}>
                        Approve
                      </Button>
                    </>
                  ) : (
                    <>
                      {rec.outcomeSummary ? (
                        <p className="text-xs text-muted-foreground w-full">{rec.outcomeSummary}</p>
                      ) : null}
                      {rec.reversible && (rec.status === 'executed' || rec.status === 'approved') ? (
                        <Button size="sm" variant="outline" onClick={() => rollback.mutate(rec.id)}>
                          Rollback
                        </Button>
                      ) : null}
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
          {(data?.items ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No items in this tab.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

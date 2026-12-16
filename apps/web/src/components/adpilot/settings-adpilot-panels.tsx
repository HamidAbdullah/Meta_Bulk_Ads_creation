'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import Link from 'next/link';
import { useAuthStore } from '@/stores/auth-store';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { signOutFirebase } from '@/lib/firebase/facebook-auth';
import { clearLocalSession } from '@/lib/session-cleanup';

import { SettingsBillingPanel } from '@/components/adpilot/settings-billing-panel';

type Tab = 'profile' | 'integrations' | 'economics' | 'tracking' | 'billing';

export function SettingsAdpilotPanels({
  profile,
}: {
  profile: { email: string; fullName: string | null; role: string; status: string };
}) {
  const params = useSearchParams();
  const router = useRouter();
  const initial = (params.get('tab') as Tab) || 'profile';
  const [tab, setTab] = useState<Tab>(initial);
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();

  const deleteAccount = useMutation({
    mutationFn: () => api.delete<{ success: boolean }>('/auth/account', token!),
    onSuccess: async () => {
      try {
        await signOutFirebase();
      } catch {
        /* The backend deletion has already revoked application sessions. */
      }
      try {
        await fetch('/api/auth/firebase/session', { method: 'DELETE' });
      } catch {
        /* Ignore cleanup failures while leaving the application. */
      }
      clearLocalSession();
      router.push('/login');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    const t = params.get('tab') as Tab | null;
    if (t) setTab(t);
  }, [params]);

  const economics = useQuery({
    queryKey: ['adpilot-economics'],
    enabled: Boolean(token) && tab === 'economics',
    queryFn: () =>
      api.get<{
        marginPercent: number | null;
        breakevenRoas: number | null;
        targetCpa: number | null;
        currency: string;
        spendCapDaily: number | null;
      }>('/adpilot/economics', token!),
  });

  const integrations = useQuery({
    queryKey: ['adpilot-integrations'],
    enabled: Boolean(token) && tab === 'integrations',
    queryFn: () => api.get('/adpilot/integrations', token!),
  });

  const tracking = useQuery({
    queryKey: ['adpilot-tracking'],
    enabled: Boolean(token) && tab === 'tracking',
    queryFn: () => api.get('/adpilot/tracking-health', token!),
  });

  const [margin, setMargin] = useState('');
  const [breakeven, setBreakeven] = useState('');
  const [targetCpa, setTargetCpa] = useState('');
  const [spendCap, setSpendCap] = useState('');
  const [shopDomain, setShopDomain] = useState('');

  useEffect(() => {
    if (!economics.data) return;
    setMargin(economics.data.marginPercent?.toString() ?? '');
    setBreakeven(economics.data.breakevenRoas?.toString() ?? '');
    setTargetCpa(economics.data.targetCpa?.toString() ?? '');
    setSpendCap(economics.data.spendCapDaily?.toString() ?? '');
  }, [economics.data]);

  const saveEconomics = useMutation({
    mutationFn: () =>
      api.patch(
        '/adpilot/economics',
        {
          marginPercent: margin === '' ? null : Number(margin),
          breakevenRoas: breakeven === '' ? null : Number(breakeven),
          targetCpa: targetCpa === '' ? null : Number(targetCpa),
          spendCapDaily: spendCap === '' ? null : Number(spendCap),
        },
        token!,
      ),
    onSuccess: () => {
      toast.success('Economics saved');
      void qc.invalidateQueries({ queryKey: ['adpilot-economics'] });
      void qc.invalidateQueries({ queryKey: ['adpilot-home'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const runAudit = useMutation({
    mutationFn: () =>
      api.post<{ score?: number; message?: string }>('/adpilot/instant-audit', {}, token!),
    onSuccess: (data) => {
      toast.success(data.message ?? `Audit complete · score ${data.score ?? '—'}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const connectShopify = useMutation({
    mutationFn: () =>
      api.post('/adpilot/integrations/shopify/connect', { shopDomain }, token!),
    onSuccess: () => {
      toast.success('Shopify connected — Meta purchases will show under Unmatched until order matching syncs');
      setShopDomain('');
      void qc.invalidateQueries({ queryKey: ['adpilot-integrations'] });
      void qc.invalidateQueries({ queryKey: ['adpilot-audiences'] });
      void qc.invalidateQueries({ queryKey: ['adpilot-home'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const disconnectShopify = useMutation({
    mutationFn: () => api.post('/adpilot/integrations/shopify/disconnect', {}, token!),
    onSuccess: () => {
      toast.success('Shopify disconnected');
      void qc.invalidateQueries({ queryKey: ['adpilot-integrations'] });
      void qc.invalidateQueries({ queryKey: ['adpilot-audiences'] });
      void qc.invalidateQueries({ queryKey: ['adpilot-home'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const tabs: { id: Tab; label: string }[] = [
    { id: 'profile', label: 'Profile' },
    { id: 'billing', label: 'Billing' },
    { id: 'integrations', label: 'Integrations' },
    { id: 'economics', label: 'Economics' },
    { id: 'tracking', label: 'Tracking' },
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Integrations, economics, and tracking — never competing with the daily command center.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? 'default' : 'outline'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === 'profile' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row label="Email" value={profile.email} />
            <Row label="Full name" value={profile.fullName ?? 'Not set'} />
            <Row label="Role" value={profile.role} />
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Status</span>
              <Badge variant={profile.status === 'active' ? 'success' : 'warning'}>
                {profile.status}
              </Badge>
            </div>
            <div className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
              <p className="font-medium text-destructive">Delete account</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Revoke Facebook connections, remove personal/provider data, and disable this login.
                Shared workspace records remain for other organization members.
              </p>
              <Button
                className="mt-3"
                size="sm"
                variant="destructive"
                disabled={deleteAccount.isPending || !token}
                onClick={() => {
                  if (window.confirm('Delete this account and revoke all connected Meta access?')) {
                    deleteAccount.mutate();
                  }
                }}
              >
                {deleteAccount.isPending ? 'Deleting…' : 'Delete my account'}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {tab === 'integrations' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Integrations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-3">
              <div>
                <p className="font-medium">Meta ad account</p>
                <p className="text-xs text-muted-foreground">OAuth connection for ads + Watchdog</p>
              </div>
              <Button asChild size="sm">
                <Link href="/meta-assets">Manage</Link>
              </Button>
            </div>
            <div className="space-y-3 rounded-lg border px-3 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium">Shopify store</p>
                  <p className="text-xs text-muted-foreground">
                    Powers blended ROAS, new vs existing, and profit. Order matching ingest follows
                    the Shopify companion doc — until then Meta purchases stay in Unmatched.
                  </p>
                </div>
                <Badge variant="outline">
                  {(integrations.data as { shopify?: { status?: string } })?.shopify?.status ??
                    'disconnected'}
                </Badge>
              </div>
              {(integrations.data as { shopify?: { status?: string; shopDomain?: string } })?.shopify
                ?.status === 'connected' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-muted-foreground flex-1">
                    {(integrations.data as { shopify?: { shopDomain?: string } }).shopify
                      ?.shopDomain ?? 'Connected'}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disconnectShopify.isPending}
                    onClick={() => disconnectShopify.mutate()}
                  >
                    Disconnect
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    placeholder="my-store.myshopify.com"
                    value={shopDomain}
                    onChange={(e) => setShopDomain(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={!shopDomain.trim() || connectShopify.isPending}
                    onClick={() => connectShopify.mutate()}
                  >
                    Connect Shopify
                  </Button>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-3">
              <div>
                <p className="font-medium">Slack</p>
                <p className="text-xs text-muted-foreground">
                  Pushes Pulse “Affects you” and Watchdog alerts the day they ship.
                </p>
              </div>
              <Badge variant="outline">Not connected</Badge>
            </div>
            <Button size="sm" disabled={runAudit.isPending} onClick={() => runAudit.mutate()}>
              Run free instant audit
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {tab === 'billing' ? <SettingsBillingPanel /> : null}

      {tab === 'economics' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Economics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Margin, breakeven ROAS, and target CPA turn every Home KPI into a verdict (green above
              / red below).
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Margin %" value={margin} onChange={setMargin} placeholder="40" />
              <Field label="Breakeven ROAS" value={breakeven} onChange={setBreakeven} placeholder="2.5" />
              <Field label="Target CPA" value={targetCpa} onChange={setTargetCpa} placeholder="24" />
              <Field
                label="Spend cap (daily, tool never exceeds)"
                value={spendCap}
                onChange={setSpendCap}
                placeholder="500"
              />
            </div>
            <Button size="sm" disabled={saveEconomics.isPending} onClick={() => saveEconomics.mutate()}>
              Save economics
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {tab === 'tracking' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tracking health</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-muted-foreground">
              {(tracking.data as { message?: string })?.message ??
                'Pixel / CAPI diagnostics and Meta↔store purchase reconciliation.'}
            </p>
            <Row
              label="Status"
              value={String((tracking.data as { status?: string })?.status ?? 'unknown')}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

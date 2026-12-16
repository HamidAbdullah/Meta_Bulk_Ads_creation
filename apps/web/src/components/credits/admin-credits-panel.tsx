'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { CreditTransactionView } from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { api } from '@/lib/api';
import { formatCredits } from '@/hooks/use-credits';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';

type LedgerResponse = {
  total: number;
  page: number;
  limit: number;
  items: CreditTransactionView[];
};

export function AdminCreditsPanel() {
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();
  const [organizationId, setOrganizationId] = useState('');
  const [amount, setAmount] = useState('100');
  const [reason, setReason] = useState('Admin adjustment');
  const [lookupId, setLookupId] = useState('');

  const ledger = useQuery({
    queryKey: ['admin-credits-ledger', lookupId],
    enabled: Boolean(token && lookupId),
    queryFn: () =>
      api.get<LedgerResponse>(
        `/admin/credits/ledger?organizationId=${encodeURIComponent(lookupId)}&limit=40`,
        token!,
      ),
  });

  const adjust = useMutation({
    mutationFn: () =>
      api.post<{ organizationId: string; balance: number; reserved: number }>(
        '/admin/credits/adjust',
        {
          organizationId: organizationId.trim(),
          amount: Number(amount),
          reason: reason.trim(),
        },
        token!,
      ),
    onSuccess: (data) => {
      toast.success(`Balance updated: ${formatCredits(data.balance)} available`);
      setLookupId(data.organizationId);
      void qc.invalidateQueries({ queryKey: ['admin-credits-ledger'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className="border-border/60">
      <CardHeader>
        <CardTitle className="text-lg">Credit admin</CardTitle>
        <CardDescription>
          Grant, deduct, or adjust organization credit balances. Positive amount grants; negative
          deducts.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="org-id">Organization ID</Label>
            <Input
              id="org-id"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              placeholder="uuid"
              className="font-mono text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="amount">Amount</Label>
            <Input
              id="amount"
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reason">Reason</Label>
            <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            className="bg-[#1877F2] hover:bg-[#166fe0]"
            disabled={!organizationId.trim() || !amount || adjust.isPending}
            onClick={() => adjust.mutate()}
          >
            {adjust.isPending ? 'Saving…' : 'Adjust balance'}
          </Button>
          <Button
            variant="outline"
            disabled={!organizationId.trim()}
            onClick={() => setLookupId(organizationId.trim())}
          >
            View ledger
          </Button>
        </div>

        {lookupId ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground font-mono">Ledger · {lookupId}</p>
            {ledger.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !ledger.data?.items.length ? (
              <p className="text-sm text-muted-foreground">No transactions.</p>
            ) : (
              <div className="max-h-72 overflow-auto rounded-lg border text-sm">
                <table className="w-full">
                  <thead className="sticky top-0 bg-muted/80 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Action</th>
                      <th className="px-3 py-2 font-medium">Credits</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.data.items.map((row) => (
                      <tr key={row.id} className="border-t border-border/50">
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                          {new Date(row.date).toLocaleString()}
                        </td>
                        <td className="px-3 py-2">{row.action || row.description}</td>
                        <td
                          className={`px-3 py-2 tabular-nums font-medium ${
                            row.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : ''
                          }`}
                        >
                          {row.amount >= 0 ? '+' : ''}
                          {formatCredits(row.amount)}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant="outline" className="capitalize">
                            {row.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground truncate max-w-[8rem]">
                          {row.referenceType
                            ? `${row.referenceType}${row.referenceId ? `/${row.referenceId.slice(0, 8)}` : ''}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

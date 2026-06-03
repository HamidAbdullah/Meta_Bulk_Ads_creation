'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Plus } from 'lucide-react';

type CampaignRow = {
  id: string;
  name: string;
  status: string;
  objective: string | null;
  source: string;
  budgetStrategy: string | null;
  specialAdCategory: string | null;
  metaAccount: { accountName: string; metaAccountId: string };
  _count: { adSets: number; uploadJobs: number };
};

export default function CampaignsPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { data, isLoading } = useQuery({
    queryKey: ['platform-campaigns'],
    queryFn: () => api.get<CampaignRow[]>('/campaigns', token),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Campaigns</h1>
          <p className="text-muted-foreground mt-1">Synced from Meta and created in Bulk Ads</p>
        </div>
        <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
          <Link href="/campaigns/new">
            <Plus className="h-4 w-4 mr-2" />
            Campaign builder
          </Link>
        </Button>
      </div>

      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-lg">All campaigns</CardTitle>
          <CardDescription>Use Campaign Builder to create new campaigns on Meta, or sync via bulk upload.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : !data?.length ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>No campaigns yet.</p>
              <Button className="mt-4" asChild variant="outline">
                <Link href="/connect-meta">Connect Meta account</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Name</th>
                    <th className="pb-3 font-medium">Account</th>
                    <th className="pb-3 font-medium">Objective</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Source</th>
                    <th className="pb-3 font-medium">Ad sets</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((c) => (
                    <tr key={c.id} className="border-b border-border/40 last:border-0">
                      <td className="py-3 font-medium">{c.name}</td>
                      <td className="py-3 text-muted-foreground">{c.metaAccount.accountName}</td>
                      <td className="py-3 text-muted-foreground text-xs">{c.objective ?? '—'}</td>
                      <td className="py-3">
                        <Badge variant={c.status === 'ACTIVE' ? 'success' : 'secondary'}>{c.status}</Badge>
                      </td>
                      <td className="py-3">
                        <Badge variant="outline">{c.source}</Badge>
                      </td>
                      <td className="py-3 tabular-nums">{c._count.adSets}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

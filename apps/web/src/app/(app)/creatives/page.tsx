'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

type CreativeRow = {
  id: string;
  index: string;
  status: string;
  uploadJob: { id: string; name: string; status: string };
  metaCreative?: { status: string; errorMessage: string | null } | null;
  metaAd?: { status: string; errorMessage: string | null } | null;
  assets: { type: string; filename: string; uploadStatus: string }[];
};

export default function CreativesPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { data, isLoading } = useQuery({
    queryKey: ['creatives'],
    queryFn: () =>
      api.get<{ items: CreativeRow[]; total: number }>('/creatives?limit=100', token),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Creatives</h1>
        <p className="text-muted-foreground mt-1">Creative groups from bulk upload jobs</p>
      </div>

      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-lg">All creatives</CardTitle>
          <CardDescription>{data?.total ?? 0} creative groups indexed by folder (001, 002…)</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !data?.items.length ? (
            <p className="text-center py-12 text-muted-foreground text-sm">No creatives yet. Run a bulk upload.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Index</th>
                    <th className="pb-3 font-medium">Job</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Assets</th>
                    <th className="pb-3 font-medium">Error</th>
                    <th className="pb-3 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((c) => (
                    <tr key={c.id} className="border-b border-border/40 last:border-0">
                      <td className="py-3 font-mono font-medium">#{c.index}</td>
                      <td className="py-3">{c.uploadJob.name}</td>
                      <td className="py-3">
                        <Badge variant={c.status === 'CREATED' ? 'success' : c.status === 'FAILED' ? 'destructive' : 'secondary'}>
                          {c.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-muted-foreground text-xs">
                        {c.assets.map((a) => a.type).join(', ')}
                      </td>
                      <td className="py-3 text-destructive text-xs max-w-xs truncate">
                        {c.metaAd?.errorMessage ?? c.metaCreative?.errorMessage ?? '—'}
                      </td>
                      <td className="py-3 text-right">
                        <Link href={`/jobs/${c.uploadJob.id}`} className="text-[#1877F2] hover:underline">
                          Job
                        </Link>
                      </td>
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

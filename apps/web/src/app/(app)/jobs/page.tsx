'use client';

import { useDeferredValue, useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Upload, Search } from 'lucide-react';

interface JobItem {
  id: string;
  name: string;
  status: string;
  totalCreatives: number;
  createdAds: number;
  failedAds: number;
  createdAt: string;
  campaign?: { name: string };
  metaAccount?: { accountName: string | null };
}

function statusVariant(status: string): 'success' | 'warning' | 'destructive' | 'secondary' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'PROCESSING' || status === 'QUEUED' || status === 'VALIDATING' || status === 'VALID_WITH_WARNINGS') {
    return 'warning';
  }
  if (status === 'FAILED' || status === 'PARTIALLY_FAILED' || status === 'VALIDATION_FAILED') return 'destructive';
  return 'secondary';
}

export default function JobsPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { filterAccountId, filterLabel } = useAccountFilter();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>('');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    setPage(1);
  }, [filterAccountId, status, deferredSearch]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.jobs(filterAccountId, page, status || undefined, deferredSearch || undefined),
    queryFn: () =>
      api.get<{ items: JobItem[]; total: number; pages: number }>(
        withMetaAccountParam('/jobs', filterAccountId, {
          limit: 20,
          page,
          ...(status ? { status } : {}),
          ...(deferredSearch.trim() ? { search: deferredSearch.trim() } : {}),
        }),
        token,
      ),
    enabled: Boolean(token),
    staleTime: 30_000,
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Upload jobs</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {filterAccountId ? filterLabel : 'All ad accounts'} · {data?.total ?? 0} total
          </p>
        </div>
        <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
          <Link href="/upload-job">
            <Upload className="h-4 w-4 mr-2" />
            New bulk upload
          </Link>
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search jobs…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
        <Select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="w-full sm:w-48 h-10"
        >
          <option value="">All statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="PROCESSING">Processing</option>
          <option value="QUEUED">Queued</option>
          <option value="FAILED">Failed</option>
          <option value="PENDING">Pending</option>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          icon={Upload}
          title="No upload jobs yet"
          description="Start a bulk upload to create ads from your creatives."
          actionLabel="Start bulk upload"
          actionHref="/upload-job"
        />
      ) : (
        <>
          <div className="space-y-3">
            {data.items.map((job) => (
              <Card
                key={job.id}
                className="border-border/60 hover:border-[#1877F2]/25 hover:shadow-md transition-all duration-200"
              >
                <CardHeader className="flex flex-row items-center justify-between py-4 gap-4">
                  <div className="min-w-0">
                    <CardTitle className="text-base truncate">{job.name}</CardTitle>
                    <p className="text-sm text-muted-foreground mt-0.5 truncate">
                      {job.metaAccount?.accountName ?? 'Ad account'} · {job.campaign?.name ?? 'Campaign'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/jobs/${job.id}`}>View</Link>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground pb-4 pt-0">
                  {job.createdAds}/{job.totalCreatives} ads created · {job.failedAds} failed ·{' '}
                  {new Date(job.createdAt).toLocaleDateString()}
                </CardContent>
              </Card>
            ))}
          </div>

          {(data.pages ?? 1) > 1 && (
            <Pagination
              page={page}
              totalPages={data.pages ?? 1}
              onPageChange={setPage}
              disabled={isFetching}
            />
          )}
        </>
      )}
    </div>
  );
}

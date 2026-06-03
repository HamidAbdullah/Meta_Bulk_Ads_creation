'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface JobItem {
  id: string;
  name: string;
  status: string;
  totalCreatives: number;
  createdAds: number;
  failedAds: number;
  createdAt: string;
  campaign?: { name: string };
}

export default function JobsPage() {
  const token = useAuthStore((s) => s.accessToken);
  const { data, isLoading } = useQuery({
    queryKey: ['jobs'],
    queryFn: () =>
      api.get<{ items: JobItem[]; total: number }>('/jobs?limit=50', token),
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold">Bulk Upload Jobs</h1>
        <Button asChild><Link href="/upload-job">New Upload</Link></Button>
      </div>
      {isLoading ? (
        <p>Loading...</p>
      ) : (
        <div className="space-y-3">
          {data?.items.map((job) => (
            <Card key={job.id}>
              <CardHeader className="flex flex-row items-center justify-between py-4">
                <div>
                  <CardTitle className="text-lg">{job.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">{job.campaign?.name} · {job.status}</p>
                </div>
                <Button variant="outline" asChild>
                  <Link href={`/jobs/${job.id}`}>View</Link>
                </Button>
              </CardHeader>
              <CardContent className="text-sm pb-4">
                {job.createdAds}/{job.totalCreatives} created · {job.failedAds} failed
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

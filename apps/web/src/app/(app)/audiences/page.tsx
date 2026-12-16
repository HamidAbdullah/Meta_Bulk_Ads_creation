import { Suspense } from 'react';
import { AudiencesCommandCenter } from '@/components/adpilot/audiences-command-center';
import { Skeleton } from '@/components/ui/skeleton';

/** PDD §6.3 Audiences — Overall / New vs existing / By audience. */
export default function AudiencesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <AudiencesCommandCenter />
    </Suspense>
  );
}

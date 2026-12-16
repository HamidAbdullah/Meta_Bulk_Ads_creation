import { Suspense } from 'react';
import { CreativesCommandCenter } from '@/components/adpilot/creatives-command-center';
import { Skeleton } from '@/components/ui/skeleton';

/** PDD §6.4 Creatives — gallery + Overall / By angle / By format / Competitors. */
export default function CreativesIntelPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <CreativesCommandCenter />
    </Suspense>
  );
}

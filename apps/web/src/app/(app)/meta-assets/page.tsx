import { Suspense } from 'react';
import MetaAssetsContent from './meta-assets-content';

export default function MetaAssetsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-muted-foreground">Loading…</div>}>
      <MetaAssetsContent />
    </Suspense>
  );
}

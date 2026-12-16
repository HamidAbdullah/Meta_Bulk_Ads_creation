'use client';

import Link from 'next/link';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const UPGRADE_HINT: Record<string, string> = {
  recommendations: 'Starter',
  adpilot: 'Pro',
  adpilotHomeLite: 'Starter',
  audienceInsights: 'Starter',
  creativeAnalysis: 'Pro',
  automation: 'Pro',
  bulkUpload: 'Starter',
  shopify: 'Starter',
};

export function FeatureLockPanel({
  feature,
  title,
  description,
}: {
  feature: string;
  title?: string;
  description?: string;
}) {
  const plan = UPGRADE_HINT[feature] ?? 'a paid';
  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Lock className="h-4 w-4 text-muted-foreground" />
          {title ?? 'Feature locked'}
        </CardTitle>
        <CardDescription>
          {description ?? `Upgrade to ${plan} to unlock this part of AdPilot.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
          <Link href="/settings?tab=billing">Upgrade to {plan}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function isFeatureLockedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /not available on the .+ plan|Upgrade to unlock/i.test(msg);
}

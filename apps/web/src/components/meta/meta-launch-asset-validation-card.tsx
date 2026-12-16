'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { MetaLaunchAssetValidation } from '@/lib/meta-launch-validation-types';
import { cn } from '@/lib/utils';

export function MetaLaunchAssetValidationCard({
  validation,
  loading,
  className,
  compact = false,
}: {
  validation?: MetaLaunchAssetValidation | null;
  loading?: boolean;
  className?: string;
  /** When true, hide success UI and only surface blocking errors. */
  compact?: boolean;
}) {
  if (loading) {
    return (
      <div className={cn('text-sm text-muted-foreground', className)}>
        Checking Meta connection…
      </div>
    );
  }

  if (!validation) return null;

  if (validation.valid) {
    if (compact) return null;
    const accountName = validation.adAccount?.name ?? 'Ad account';
    const pageName = validation.page?.name ?? 'Facebook Page';
    return (
      <div
        className={cn(
          'rounded-lg border border-green-500/30 bg-green-500/5 px-3 py-2 text-sm text-green-800 dark:text-green-300',
          className,
        )}
      >
        <p className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {accountName} · {pageName}
          </span>
        </p>
      </div>
    );
  }

  const failedChecks = [
    validation.code !== 'INSTAGRAM_NOT_SELECTED' &&
      validation.code !== 'PAGE_NOT_SELECTED' &&
      !validation.checks.adAccountCanAccessPage &&
      'Ad account cannot access the Facebook Page',
    validation.code !== 'INSTAGRAM_NOT_SELECTED' &&
      validation.requiresInstagram &&
      validation.checks.adAccountCanAccessInstagram === false &&
      'Ad account cannot access the Instagram account',
    validation.code !== 'INSTAGRAM_NOT_SELECTED' &&
      validation.requiresInstagram &&
      validation.checks.pageLinkedToInstagram === false &&
      'Facebook Page is not linked to Instagram',
    validation.code !== 'INSTAGRAM_NOT_SELECTED' &&
      validation.checks.sameBusinessManager === false &&
      'Assets are not in the same Business Manager',
  ].filter((label): label is string => Boolean(label));

  return (
    <div className={cn('rounded-lg border border-destructive/50 bg-destructive/5 p-4 space-y-2', className)}>
      <p className="font-medium text-destructive flex items-center gap-2 text-sm">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {validation.message}
      </p>
      {validation.fix ? <p className="text-sm text-muted-foreground">{validation.fix}</p> : null}
      {failedChecks.length > 0 && (
        <ul className="text-sm text-destructive/90 list-disc pl-5 space-y-0.5">
          {failedChecks.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

'use client';

import { AlertTriangle, CheckCircle2, MinusCircle } from 'lucide-react';
import type { MetaLaunchAssetValidation } from '@/lib/meta-launch-validation-types';
import { cn } from '@/lib/utils';

function CheckRow({ ok, label, skipped }: { ok: boolean; label: string; skipped?: boolean }) {
  if (skipped) {
    return (
      <li className="flex items-center gap-2 text-sm text-muted-foreground">
        <MinusCircle className="h-4 w-4 shrink-0" />
        {label} (skipped)
      </li>
    );
  }
  return (
    <li className={cn('flex items-center gap-2 text-sm', ok ? 'text-green-700 dark:text-green-400' : 'text-destructive')}>
      {ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
      {label}
    </li>
  );
}

function placementModeLabel(mode: MetaLaunchAssetValidation['placementMode']): string {
  if (mode === 'facebook_only') return 'Facebook Only';
  if (mode === 'facebook_and_instagram') return 'Facebook + Instagram';
  return String(mode);
}

export function MetaLaunchAssetValidationCard({
  validation,
  loading,
  className,
}: {
  validation?: MetaLaunchAssetValidation | null;
  loading?: boolean;
  className?: string;
}) {
  if (loading) {
    return (
      <div className={cn('rounded-lg border p-4 text-sm text-muted-foreground', className)}>
        Checking Meta ad account and Page assignment…
      </div>
    );
  }

  if (!validation) return null;

  const { placementMode, requiresInstagram, checks } = validation;
  const adAccount = validation.adAccount;
  const page = validation.page;
  const instagram = validation.instagram;

  const assetRows = [
    { label: 'Ad Account', ref: adAccount },
    { label: 'Facebook Page', ref: page },
    ...(requiresInstagram ? [{ label: 'Instagram Account', ref: instagram }] : []),
  ];

  const modeBanner = (
    <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs font-mono space-y-0.5">
      <p>
        <span className="text-muted-foreground">placementMode</span>{' '}
        <span className="text-foreground">{placementMode}</span>
      </p>
      <p>
        <span className="text-muted-foreground">requiresInstagram</span>{' '}
        <span className="text-foreground">{String(requiresInstagram)}</span>
      </p>
      <p className="text-muted-foreground pt-0.5">
        Creative placement mode: {placementModeLabel(placementMode)}
      </p>
      {requiresInstagram === false && (
        <p className="text-muted-foreground">
          Instagram validation skipped because placement mode is Facebook Only.
        </p>
      )}
    </div>
  );

  if (validation.valid) {
    return (
      <div className={cn('rounded-lg border border-green-500/40 bg-green-500/5 p-4 space-y-3', className)}>
        <p className="font-medium text-green-800 dark:text-green-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          Meta assets ready for bulk upload
        </p>
        {modeBanner}
        <dl className={cn('grid gap-2 text-sm', requiresInstagram ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          {assetRows.map(({ label, ref }) => (
            <div key={label} className="rounded-md bg-background/60 px-3 py-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-medium truncate" title={ref?.name}>
                {ref?.name ?? '—'}
              </dd>
            </div>
          ))}
        </dl>
        <ul className="space-y-1 border-t pt-3">
          <CheckRow ok={checks.adAccountCanAccessPage} label="Ad account can access Facebook Page" />
          <CheckRow
            ok={checks.adAccountCanAccessInstagram ?? false}
            skipped={checks.adAccountCanAccessInstagram === null}
            label="Ad account can access Instagram account"
          />
          <CheckRow
            ok={checks.pageLinkedToInstagram ?? false}
            skipped={checks.pageLinkedToInstagram === null}
            label="Facebook Page is linked to Instagram"
          />
          <CheckRow
            ok={checks.sameBusinessManager ?? false}
            skipped={checks.sameBusinessManager === null}
            label="Assets share the same Business Manager"
          />
        </ul>
      </div>
    );
  }

  return (
    <div className={cn('rounded-lg border border-destructive/50 bg-destructive/5 p-4 space-y-4', className)}>
      <div>
        <p className="font-semibold text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {validation.message}
        </p>
        {validation.fix ? <p className="text-sm text-muted-foreground mt-2">{validation.fix}</p> : null}
        {validation.code ? (
          <p className="text-xs text-muted-foreground mt-1 font-mono">code: {validation.code}</p>
        ) : null}
      </div>
      {modeBanner}
      <dl className={cn('grid gap-2 text-sm', requiresInstagram ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
        {assetRows.map(({ label, ref }) => (
          <div key={label} className="rounded-md border bg-background px-3 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium truncate" title={ref?.name}>
              {ref?.name ?? 'Not configured'}
            </dd>
          </div>
        ))}
      </dl>
      <ul className="space-y-1 border-t pt-3">
        <CheckRow ok={checks.adAccountCanAccessPage} label="Ad account can access Facebook Page" />
        <CheckRow
          ok={checks.adAccountCanAccessInstagram ?? false}
          skipped={checks.adAccountCanAccessInstagram === null}
          label="Ad account can access Instagram account"
        />
        <CheckRow
          ok={checks.pageLinkedToInstagram ?? false}
          skipped={checks.pageLinkedToInstagram === null}
          label="Facebook Page is linked to Instagram"
        />
        <CheckRow
          ok={checks.sameBusinessManager ?? false}
          skipped={checks.sameBusinessManager === null}
          label="Assets share the same Business Manager"
        />
      </ul>
    </div>
  );
}

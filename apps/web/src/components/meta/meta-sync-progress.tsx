'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SyncStep {
  id: string;
  label: string;
  status: 'pending' | 'loading' | 'done' | 'error';
}

const DEFAULT_STEPS: SyncStep[] = [
  { id: 'profile', label: 'Facebook Profile', status: 'pending' },
  { id: 'pages', label: 'Pages', status: 'pending' },
  { id: 'adaccounts', label: 'Ad Accounts', status: 'pending' },
  { id: 'instagram', label: 'Instagram Accounts', status: 'pending' },
  { id: 'business', label: 'Business Managers', status: 'pending' },
];

interface MetaSyncProgressProps {
  active?: boolean;
  completedSteps?: SyncStep[];
  className?: string;
}

export function MetaSyncProgress({ active, completedSteps, className }: MetaSyncProgressProps) {
  const [steps, setSteps] = useState<SyncStep[]>(completedSteps ?? DEFAULT_STEPS);

  useEffect(() => {
    if (completedSteps) {
      setSteps(completedSteps);
      return;
    }
    if (!active) return;

    setSteps(DEFAULT_STEPS);
    let i = 0;
    const timer = setInterval(() => {
      setSteps((prev) =>
        prev.map((s, idx) => {
          if (idx < i) return { ...s, status: 'done' as const };
          if (idx === i) return { ...s, status: 'loading' as const };
          return s;
        }),
      );
      i += 1;
      if (i > DEFAULT_STEPS.length) {
        setSteps((prev) => prev.map((s) => ({ ...s, status: 'done' as const })));
        clearInterval(timer);
      }
    }, 400);
    return () => clearInterval(timer);
  }, [active, completedSteps]);

  if (!active && !completedSteps) return null;

  const allDone = steps.every((s) => s.status === 'done');

  return (
    <div className={cn('rounded-xl border bg-card/80 backdrop-blur p-5 space-y-3', className)}>
      <p className="text-sm font-medium">{allDone ? 'Sync completed' : 'Syncing Meta assets…'}</p>
      <ul className="space-y-2">
        {steps.map((step) => (
          <li key={step.id} className="flex items-center gap-3 text-sm">
            {step.status === 'done' ? (
              <Check className="h-4 w-4 text-emerald-500 shrink-0" />
            ) : step.status === 'loading' ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#1877F2] shrink-0" />
            ) : step.status === 'error' ? (
              <span className="h-4 w-4 rounded-full bg-amber-500/20 text-amber-600 text-[10px] flex items-center justify-center shrink-0">
                !
              </span>
            ) : (
              <span className="h-4 w-4 rounded-full border border-muted-foreground/30 shrink-0" />
            )}
            <span className={step.status === 'pending' ? 'text-muted-foreground' : 'text-foreground'}>
              {step.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function buildSyncStepsFromResult(result: {
  adAccountCount: number;
  pageCount: number;
  instagramCount: number;
  businessCount: number;
}): SyncStep[] {
  return [
    { id: 'profile', label: 'Facebook Profile', status: 'done' },
    { id: 'pages', label: 'Pages', status: 'done' },
    {
      id: 'adaccounts',
      label: 'Ad Accounts',
      status: result.adAccountCount > 0 ? 'done' : 'error',
    },
    { id: 'instagram', label: 'Instagram Accounts', status: 'done' },
    { id: 'business', label: 'Business Managers', status: 'done' },
  ];
}

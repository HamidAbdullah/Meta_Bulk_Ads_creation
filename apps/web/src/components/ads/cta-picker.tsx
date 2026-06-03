'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { formatCtaLabel } from '@bulk-ads/shared';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Sparkles } from 'lucide-react';

type CtaOption = { value: string; label: string; source: 'account' | 'default' };

export function CtaPicker({
  metaAccountId,
  value,
  onChange,
  disabled,
}: {
  metaAccountId: string;
  value: string;
  onChange: (cta: string) => void;
  disabled?: boolean;
}) {
  const token = useAuthStore((s) => s.accessToken);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['cta-options', metaAccountId],
    queryFn: () => api.get<CtaOption[]>(`/meta/accounts/${metaAccountId}/cta-options`, token),
    enabled: !!metaAccountId && !!token,
    staleTime: 5 * 60 * 1000,
  });

  if (!metaAccountId) {
    return <p className="text-sm text-muted-foreground">Select a Meta ad account first.</p>;
  }

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  }

  const options = data ?? [];
  const accountOptions = options.filter((o) => o.source === 'account');
  const defaultOptions = options.filter((o) => o.source === 'default');

  return (
    <div className="space-y-4">
      {isError && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          Could not load account CTAs — showing defaults.
        </p>
      )}
      {accountOptions.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-[#1877F2]" />
            From your ad account
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {accountOptions.map((opt) => (
              <CtaChip
                key={opt.value}
                option={opt}
                selected={value === opt.value}
                onSelect={() => onChange(opt.value)}
                disabled={disabled}
              />
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">Standard options</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {(defaultOptions.length ? defaultOptions : options).map((opt) => (
            <CtaChip
              key={opt.value}
              option={opt}
              selected={value === opt.value}
              onSelect={() => onChange(opt.value)}
              disabled={disabled}
            />
          ))}
        </div>
      </div>
      {value && (
        <p className="text-xs text-muted-foreground">
          Selected: <strong className="text-foreground">{formatCtaLabel(value)}</strong> ({value})
        </p>
      )}
    </div>
  );
}

function CtaChip({
  option,
  selected,
  onSelect,
  disabled,
}: {
  option: CtaOption;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-all',
        selected
          ? 'border-[#1877F2] bg-[#1877F2]/10 text-[#1877F2] ring-2 ring-[#1877F2]/30'
          : 'border-border hover:border-[#1877F2]/40 hover:bg-muted/50',
        disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      {option.label}
    </button>
  );
}

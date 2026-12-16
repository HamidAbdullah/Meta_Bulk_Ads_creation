'use client';

import { memo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DATE_PRESETS,
  type DatePreset,
  type DateFilterValue,
  presetToApiPreset,
} from '@/lib/intelligence-types';
import { cn } from '@/lib/utils';

export const DatePresetPicker = memo(function DatePresetPicker({
  preset,
  onPresetChange,
  filter,
  onFilterChange,
  className,
}: {
  preset: DatePreset;
  onPresetChange: (v: DatePreset) => void;
  filter: DateFilterValue;
  onFilterChange: (v: DateFilterValue) => void;
  className?: string;
}) {
  const [since, setSince] = useState(filter.mode === 'custom' ? filter.since : '');
  const [until, setUntil] = useState(filter.mode === 'custom' ? filter.until : '');

  const applyCustom = () => {
    if (!since || !until) return;
    onFilterChange({ mode: 'custom', since, until });
  };

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {DATE_PRESETS.map((p) => (
          <Button
            key={p.value}
            size="sm"
            variant={preset === p.value ? 'default' : 'outline'}
            className={cn(
              'h-8 text-xs sm:text-sm',
              preset === p.value && 'bg-[#1877F2] hover:bg-[#166fe0]',
            )}
            onClick={() => {
              onPresetChange(p.value);
              if (p.value !== 'custom' && p.apiPreset) {
                onFilterChange({ mode: 'preset', preset: p.apiPreset });
              }
            }}
          >
            {p.label}
          </Button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="date-filter-start" className="text-xs text-muted-foreground">Start</label>
            <Input id="date-filter-start" type="date" value={since} onChange={(e) => setSince(e.target.value)} className="h-8" />
          </div>
          <div>
            <label htmlFor="date-filter-end" className="text-xs text-muted-foreground">End</label>
            <Input id="date-filter-end" type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="h-8" />
          </div>
          <Button size="sm" className="h-8" onClick={applyCustom} disabled={!since || !until}>
            Apply
          </Button>
        </div>
      )}
    </div>
  );
});

export { presetToApiPreset };

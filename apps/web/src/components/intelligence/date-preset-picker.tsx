'use client';

import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { DATE_PRESETS, type DatePreset } from '@/lib/intelligence-types';
import { cn } from '@/lib/utils';

export const DatePresetPicker = memo(function DatePresetPicker({
  value,
  onChange,
  className,
}: {
  value: DatePreset;
  onChange: (v: DatePreset) => void;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap gap-1.5 sm:gap-2', className)}>
      {DATE_PRESETS.map((preset) => (
        <Button
          key={preset.value}
          size="sm"
          variant={value === preset.value ? 'default' : 'outline'}
          className={cn(
            'h-8 text-xs sm:text-sm',
            value === preset.value && 'bg-[#1877F2] hover:bg-[#166fe0]',
          )}
          onClick={() => onChange(preset.value)}
        >
          {preset.label}
        </Button>
      ))}
    </div>
  );
});

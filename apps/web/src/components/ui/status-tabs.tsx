'use client';

import { cn } from '@/lib/utils';
import type { StatusTabId } from '@bulk-ads/shared';

const TABS: { id: StatusTabId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'draft', label: 'Drafts' },
];

export function StatusTabs({
  value,
  onChange,
  counts,
}: {
  value: StatusTabId;
  onChange: (id: StatusTabId) => void;
  counts?: Partial<Record<StatusTabId, number>>;
}) {
  return (
    <div className="flex flex-wrap gap-2 p-1 rounded-lg bg-muted/50 border border-border/60">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={cn(
            'px-4 py-2 rounded-md text-sm font-medium transition-all',
            value === tab.id
              ? 'bg-background text-foreground shadow-sm ring-1 ring-border/60'
              : 'text-muted-foreground hover:text-foreground hover:bg-background/60',
          )}
        >
          {tab.label}
          {counts?.[tab.id] != null && (
            <span
              className={cn(
                'ml-2 tabular-nums text-xs px-1.5 py-0.5 rounded-full',
                value === tab.id ? 'bg-[#1877F2]/15 text-[#1877F2]' : 'bg-muted text-muted-foreground',
              )}
            >
              {counts[tab.id]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

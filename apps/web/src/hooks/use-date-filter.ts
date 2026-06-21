'use client';

import { useEffect, useState } from 'react';
import {
  type DatePreset,
  type DateFilterValue,
  presetToApiPreset,
} from '@/lib/intelligence-types';

const STORAGE_KEY = 'bulk-ads-date-filter';

function loadSaved(): { preset: DatePreset; filter: DateFilterValue } {
  if (typeof window === 'undefined') {
    return { preset: 'last_7d', filter: { mode: 'preset', preset: 'last_7d' } };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as { preset: DatePreset; filter: DateFilterValue };
  } catch {
    /* ignore */
  }
  return { preset: 'last_7d', filter: { mode: 'preset', preset: 'last_7d' } };
}

export function useDateFilter() {
  const [datePreset, setDatePreset] = useState<DatePreset>('last_7d');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ mode: 'preset', preset: 'last_7d' });

  useEffect(() => {
    const saved = loadSaved();
    setDatePreset(saved.preset);
    setDateFilter(saved.filter);
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ preset: datePreset, filter: dateFilter }));
  }, [datePreset, dateFilter]);

  const onPresetChange = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset !== 'custom') {
      setDateFilter({ mode: 'preset', preset: presetToApiPreset(preset) });
    }
  };

  return { datePreset, dateFilter, setDatePreset: onPresetChange, setDateFilter };
}

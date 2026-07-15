'use client';

import { useEffect, useState } from 'react';
import {
  type DatePreset,
  type DateFilterValue,
  presetToApiPreset,
  normalizeApiDatePreset,
  LEGACY_DATE_PRESET_ALIASES,
} from '@/lib/intelligence-types';

const STORAGE_KEY = 'bulk-ads-date-filter';

function normalizeSavedPreset(preset: string): DatePreset {
  if (preset in LEGACY_DATE_PRESET_ALIASES) return 'last_14d';
  const api = normalizeApiDatePreset(preset);
  if (api === preset) return preset as DatePreset;
  if (preset === 'custom') return 'custom';
  return api as DatePreset;
}

function normalizeSavedFilter(
  preset: string,
  filter: DateFilterValue,
): { preset: DatePreset; filter: DateFilterValue } {
  const normalizedPreset = normalizeSavedPreset(preset);
  if (filter.mode === 'custom') {
    return { preset: 'custom', filter };
  }
  const apiPreset = presetToApiPreset(normalizedPreset);
  return {
    preset: normalizedPreset,
    filter: { mode: 'preset', preset: apiPreset },
  };
}

function loadSaved(): { preset: DatePreset; filter: DateFilterValue } {
  if (typeof window === 'undefined') {
    return { preset: 'last_7d', filter: { mode: 'preset', preset: 'last_7d' } };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { preset: string; filter: DateFilterValue };
      return normalizeSavedFilter(parsed.preset, parsed.filter);
    }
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

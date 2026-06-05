import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface MetaAccountOption {
  id: string;
  metaAccountId: string;
  accountName: string | null;
  isSelected?: boolean;
}

export const META_STORAGE_KEY = 'bulk-ads-meta';

interface MetaState {
  /** null = show all ad accounts; string = filter to this Meta account DB id */
  filterAccountId: string | null;
  /** @deprecated use filterAccountId — kept for migration */
  selectedAccountId: string | null;
  setFilterAccountId: (id: string | null) => void;
  setSelectedAccountId: (id: string | null) => void;
  reset: () => void;
}

export const useMetaStore = create<MetaState>()(
  persist(
    (set) => ({
      filterAccountId: null,
      selectedAccountId: null,
      setFilterAccountId: (id) => set({ filterAccountId: id, selectedAccountId: id }),
      setSelectedAccountId: (id) => set({ selectedAccountId: id, filterAccountId: id }),
      reset: () => set({ filterAccountId: null, selectedAccountId: null }),
    }),
    {
      name: META_STORAGE_KEY,
      partialize: (s) => ({
        filterAccountId: s.filterAccountId,
        selectedAccountId: s.selectedAccountId,
      }),
    },
  ),
);

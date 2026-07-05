import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isMetaAccountDbId } from '@/lib/meta-account-id';

export type { MetaAccountDbId } from '@/lib/meta-account-id';
export { isMetaAccountDbId } from '@/lib/meta-account-id';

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
      setFilterAccountId: (id) => {
        if (id !== null && !isMetaAccountDbId(id)) {
          if (typeof console !== 'undefined') {
            console.warn('[meta-store] Rejected non-UUID filterAccountId:', id);
          }
          return;
        }
        set({ filterAccountId: id, selectedAccountId: id });
      },
      setSelectedAccountId: (id) => {
        if (id !== null && !isMetaAccountDbId(id)) return;
        set({ selectedAccountId: id, filterAccountId: id });
      },
      reset: () => set({ filterAccountId: null, selectedAccountId: null }),
    }),
    {
      name: META_STORAGE_KEY,
      partialize: (s) => ({
        filterAccountId: s.filterAccountId,
        selectedAccountId: s.selectedAccountId,
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<MetaState> | undefined;
        const filterAccountId = isMetaAccountDbId(saved?.filterAccountId)
          ? saved.filterAccountId
          : null;
        const selectedAccountId = isMetaAccountDbId(saved?.selectedAccountId)
          ? saved.selectedAccountId
          : null;
        return {
          ...current,
          ...saved,
          filterAccountId,
          selectedAccountId,
        };
      },
    },
  ),
);

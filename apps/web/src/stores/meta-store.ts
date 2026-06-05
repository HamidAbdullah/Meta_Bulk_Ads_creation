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
  selectedAccountId: string | null;
  setSelectedAccountId: (id: string | null) => void;
  reset: () => void;
}

export const useMetaStore = create<MetaState>()(
  persist(
    (set) => ({
      selectedAccountId: null,
      setSelectedAccountId: (id) => set({ selectedAccountId: id }),
      reset: () => set({ selectedAccountId: null }),
    }),
    { name: META_STORAGE_KEY },
  ),
);

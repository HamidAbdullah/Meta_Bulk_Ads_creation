import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface MetaAccountOption {
  id: string;
  metaAccountId: string;
  accountName: string | null;
  isSelected?: boolean;
}

interface MetaState {
  selectedAccountId: string | null;
  setSelectedAccountId: (id: string | null) => void;
}

export const useMetaStore = create<MetaState>()(
  persist(
    (set) => ({
      selectedAccountId: null,
      setSelectedAccountId: (id) => set({ selectedAccountId: id }),
    }),
    { name: 'bulk-ads-meta' },
  ),
);

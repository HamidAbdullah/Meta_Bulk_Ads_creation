import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isMetaAccountDbId } from '@/lib/meta-account-id';
import type { WizardMediaType } from './wizard-store.types';

export type { WizardMediaType };

export interface WizardState {
  step: number;
  mediaType: WizardMediaType;
  metaAccountId: string;
  campaignId: string;
  adSetId: string;
  jobId: string;
  name: string;
  primaryText: string;
  headline: string;
  description: string;
  cta: string;
  destinationUrl: string;
  publishStatus: 'DRAFT' | 'PUBLISH';
  validationReport: unknown;
  setField: <K extends keyof WizardState>(key: K, value: WizardState[K]) => void;
  nextStep: () => void;
  prevStep: () => void;
  reset: () => void;
}

const WIZARD_MAX_STEP = 7;

const initial = {
  step: 1,
  mediaType: 'IMAGE' as WizardMediaType,
  metaAccountId: '',
  campaignId: '',
  adSetId: '',
  jobId: '',
  name: '',
  primaryText: '',
  headline: '',
  description: '',
  cta: 'LEARN_MORE',
  destinationUrl: 'https://example.com',
  publishStatus: 'DRAFT' as const,
  validationReport: null,
};

export const useWizardStore = create<WizardState>()(
  persist(
    (set) => ({
      ...initial,
      setField: (key, value) => set({ [key]: value }),
      nextStep: () => set((s) => ({ step: Math.min(s.step + 1, WIZARD_MAX_STEP) })),
      prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 1) })),
      reset: () => set(initial),
    }),
    {
      name: 'bulk-ads-wizard',
      merge: (persisted, current) => {
        const saved = persisted as Partial<WizardState> | undefined;
        const metaAccountId =
          saved?.metaAccountId && isMetaAccountDbId(saved.metaAccountId)
            ? saved.metaAccountId
            : '';
        return { ...current, ...saved, metaAccountId };
      },
    },
  ),
);

/** Wait until zustand persist has rehydrated from localStorage. */
export function waitForWizardHydration(): Promise<void> {
  if (useWizardStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsub = useWizardStore.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

/**
 * Resume the saved wizard only for failed / in-progress jobs.
 * Ready-to-launch drafts, completed, and cancelled jobs start Create New.
 */
export function shouldResumeWizardJob(status: string, hasValidationReport: boolean): boolean {
  if (
    status === 'VALIDATING' ||
    status === 'QUEUED' ||
    status === 'PROCESSING' ||
    status === 'FAILED' ||
    status === 'PARTIALLY_FAILED' ||
    status === 'VALIDATION_FAILED'
  ) {
    return true;
  }
  // Job created but upload/validation not finished yet — still "in progress"
  if (status === 'PENDING' && !hasValidationReport) {
    return true;
  }
  return false;
}

export { WIZARD_MAX_STEP };

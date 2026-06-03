import { create } from 'zustand';

export type WizardMediaType = 'IMAGE' | 'VIDEO';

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

const WIZARD_MAX_STEP = 9;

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

export const useWizardStore = create<WizardState>((set) => ({
  ...initial,
  setField: (key, value) => set({ [key]: value }),
  nextStep: () => set((s) => ({ step: Math.min(s.step + 1, WIZARD_MAX_STEP) })),
  prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 1) })),
  reset: () => set(initial),
}));

export { WIZARD_MAX_STEP };

/** UI options for Meta `is_adset_budget_sharing_enabled` (ABO campaigns) */
export const ADSET_BUDGET_SHARING_OPTIONS = [
  {
    value: false,
    label: 'Off',
    description: 'Each ad set uses only its own budget (recommended default).',
  },
  {
    value: true,
    label: 'On',
    description:
      'Ad sets can share up to 20% of their budget with other ad sets to improve overall performance.',
  },
] as const;

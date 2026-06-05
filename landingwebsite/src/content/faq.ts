export const homepageFaq = [
  {
    question: 'How does Meta integration work?',
    answer:
      'Meta Ad Studio connects via secure Facebook Login. We sync your ad accounts, pages, and Instagram assets into your organization workspace. You select an account, choose a campaign and ad set, then launch bulk uploads — all without leaving the platform.',
  },
  {
    question: 'Do I need my own Meta app?',
    answer:
      'No. For most customers, our platform Meta app handles OAuth and asset sync. Enterprise customers can optionally configure their own Meta App ID and secret in workspace settings.',
  },
  {
    question: 'Can I manage multiple ad accounts?',
    answer:
      'Yes. Connect Facebook once and sync all ad accounts you have access to. Switch between accounts instantly and filter dashboard metrics by account.',
  },
  {
    question: 'Is my data secure?',
    answer:
      'Access tokens are encrypted at rest with AES-256-GCM. Each organization workspace is tenant-isolated. We never share Meta assets across organizations.',
  },
  {
    question: 'Can agencies use this?',
    answer:
      'Absolutely. Meta Ad Studio is built for agencies with organization workspaces, role-based access, and bulk workflows designed to replace hours of manual Ads Manager work.',
  },
] as const;

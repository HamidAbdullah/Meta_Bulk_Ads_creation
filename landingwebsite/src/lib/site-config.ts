export const siteConfig = {
  name: 'Meta Ad Studio',
  tagline: 'Bulk Meta Ads Creation Platform',
  description:
    'Connect your Meta account, upload creatives in bulk, and launch hundreds of Meta ads in minutes instead of hours. Built for agencies, media buyers, and performance marketers.',
  url: process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'http://localhost:3001',
  appUrl: process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000',
  ogImage: '/opengraph-image',
  links: {
    twitter: 'https://twitter.com/metaadstudio',
    linkedin: 'https://linkedin.com/company/metaadstudio',
  },
  contactEmail: 'hello@metaadstudio.com',
} as const;

export const navLinks = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
  { href: '/blog', label: 'Blog' },
] as const;

export const footerLinks = {
  product: [
    { href: '/features', label: 'Features' },
    { href: '/pricing', label: 'Pricing' },
    { href: '/contact', label: 'Contact' },
  ],
  legal: [
    { href: '/privacy-policy', label: 'Privacy Policy' },
    { href: '/terms-of-service', label: 'Terms of Service' },
    { href: '/data-deletion', label: 'Data Deletion' },
  ],
  account: [{ href: '/login', label: 'Login' }],
} as const;

import { PageHeader } from '@/components/marketing/page-header';
import { PricingCards, PricingFaq } from '@/components/marketing/pricing-cards';
import { createMetadata } from '@/lib/seo';

export const metadata = createMetadata({
  title: 'Pricing',
  description: 'Simple, transparent pricing for Meta Ad Studio. Free, Starter, Pro, and Agency plans.',
  path: '/pricing',
});

export default function PricingPage() {
  return (
    <>
      <PageHeader
        title="Pricing that scales with you"
        description="Start free. Upgrade as your creative volume grows. No checkout yet — Stripe integration coming soon."
      />
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <PricingCards />
        <PricingFaq />
      </div>
    </>
  );
}

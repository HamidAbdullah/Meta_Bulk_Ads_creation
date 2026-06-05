import { PageHeader } from '@/components/marketing/page-header';
import { Button } from '@/components/ui/button';
import { createMetadata } from '@/lib/seo';

export const metadata = createMetadata({
  title: 'Blog',
  description: 'Meta Ad Studio blog — tips for bulk Meta ads, agency workflows, and product updates.',
  path: '/blog',
});

export default function BlogPage() {
  return (
    <>
      <PageHeader
        title="Blog"
        description="Insights on bulk Meta ads, agency workflows, and product updates."
      />
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <div className="glass rounded-2xl p-12">
          <p className="text-lg font-medium">Coming soon</p>
          <p className="mt-2 text-muted-foreground">
            We&apos;re preparing guides on bulk creative testing, agency scaling, and Meta Ads Manager alternatives.
          </p>
          <Button href="/" variant="secondary" className="mt-8">
            Back to home
          </Button>
        </div>
      </div>
    </>
  );
}

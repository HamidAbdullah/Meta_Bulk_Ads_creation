import { PageHeader } from '@/components/marketing/page-header';
import { createMetadata } from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';

export const metadata = createMetadata({
  title: 'About',
  description: 'Meta Ad Studio helps agencies and media buyers create hundreds of Meta ads in minutes.',
  path: '/about',
});

export default function AboutPage() {
  return (
    <>
      <PageHeader
        title="About Meta Ad Studio"
        description="We're building the bulk Meta ads platform performance teams wish existed."
      />
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 prose prose-neutral dark:prose-invert">
        <p className="text-lg text-muted-foreground leading-relaxed">
          {siteConfig.name} was created for a simple reason: creating Meta ads at scale is still painfully manual.
          Agencies, media buyers, and e-commerce brands spend hours in Ads Manager duplicating the same workflow —
          upload creatives, configure ad sets, publish, repeat.
        </p>
        <p className="mt-6 text-muted-foreground leading-relaxed">
          We built a platform that connects directly to Meta, validates your creative folders, and launches hundreds
          of ads in a single job — with organization workspaces, encrypted token storage, and real-time progress tracking.
        </p>
        <h2 className="mt-12 text-2xl font-bold">Our mission</h2>
        <p className="mt-4 text-muted-foreground">
          Give every performance marketer the throughput of an enterprise team — without enterprise headcount.
        </p>
        <h2 className="mt-12 text-2xl font-bold">Who we serve</h2>
        <ul className="mt-4 space-y-2 text-muted-foreground">
          <li>Marketing agencies managing multiple client ad accounts</li>
          <li>Media buyers running high-volume creative tests</li>
          <li>E-commerce brands launching seasonal campaigns at scale</li>
          <li>Freelancers delivering bulk ad creation for clients</li>
        </ul>
      </div>
    </>
  );
}

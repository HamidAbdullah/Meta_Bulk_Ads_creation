import { PageHeader } from '@/components/marketing/page-header';
import { LeadForm } from '@/components/marketing/lead-form';
import { createMetadata } from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';
import { Mail, MessageSquare, Video } from 'lucide-react';

export const metadata = createMetadata({
  title: 'Contact',
  description: 'Get in touch with Meta Ad Studio — demo requests, sales, and support.',
  path: '/contact',
});

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string; plan?: string }>;
}) {
  const params = await searchParams;
  const showDemo = params.demo === '1';

  return (
    <>
      <PageHeader
        title="Contact us"
        description="Questions, demos, or enterprise plans — we'd love to hear from you."
      />
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-3">
          <div className="space-y-6">
            <div className="glass rounded-2xl p-6">
              <Mail className="h-6 w-6 text-primary" />
              <h3 className="mt-3 font-semibold">Email</h3>
              <a href={`mailto:${siteConfig.contactEmail}`} className="mt-1 text-sm text-primary hover:underline">
                {siteConfig.contactEmail}
              </a>
            </div>
            <div className="glass rounded-2xl p-6">
              <Video className="h-6 w-6 text-primary" />
              <h3 className="mt-3 font-semibold">Demo</h3>
              <p className="mt-1 text-sm text-muted-foreground">See bulk upload and Meta sync in a live walkthrough.</p>
            </div>
            <div className="glass rounded-2xl p-6">
              <MessageSquare className="h-6 w-6 text-primary" />
              <h3 className="mt-3 font-semibold">Sales</h3>
              <p className="mt-1 text-sm text-muted-foreground">Agency and enterprise plans with custom onboarding.</p>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-10">
            {showDemo ? (
              <section className="glass rounded-2xl p-8">
                <h2 className="text-xl font-semibold">Request a demo</h2>
                <p className="mt-2 text-sm text-muted-foreground">We&apos;ll schedule a personalized walkthrough.</p>
                <div className="mt-6">
                  <LeadForm type="demo" />
                </div>
              </section>
            ) : null}

            <section className="glass rounded-2xl p-8">
              <h2 className="text-xl font-semibold">Send a message</h2>
              <div className="mt-6">
                <LeadForm type="contact" plan={params.plan} />
              </div>
            </section>

            <section className="glass rounded-2xl p-8">
              <h2 className="text-xl font-semibold">Join the waitlist</h2>
              <p className="mt-2 text-sm text-muted-foreground">Early access to new features and pricing.</p>
              <div className="mt-6">
                <LeadForm type="waitlist" />
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

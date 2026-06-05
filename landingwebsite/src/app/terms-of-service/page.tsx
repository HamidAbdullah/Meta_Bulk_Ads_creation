import { PageHeader } from '@/components/marketing/page-header';
import { createMetadata } from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';

export const metadata = createMetadata({
  title: 'Terms of Service',
  path: '/terms-of-service',
});

export default function TermsPage() {
  return (
    <>
      <PageHeader title="Terms of Service" description="Please read these terms before using Meta Ad Studio." />
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 text-muted-foreground [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-2 [&_p]:mt-4 [&_p]:leading-relaxed">
        <p>By accessing {siteConfig.name}, you agree to these Terms of Service.</p>
        <h2>Service description</h2>
        <p>{siteConfig.name} provides bulk Meta (Facebook/Instagram) ad creation tools including creative upload, validation, and campaign management.</p>
        <h2>Account responsibilities</h2>
        <p>You are responsible for maintaining the security of your account and complying with Meta&apos;s advertising policies and terms.</p>
        <h2>Acceptable use</h2>
        <ul>
          <li>Do not use the service for illegal or fraudulent advertising</li>
          <li>Do not attempt to access other organizations&apos; data</li>
          <li>Do not reverse engineer or abuse API rate limits</li>
        </ul>
        <h2>Limitation of liability</h2>
        <p>The service is provided &quot;as is.&quot; We are not liable for ad disapprovals, Meta API outages, or campaign performance.</p>
        <h2>Contact</h2>
        <p><a href={`mailto:${siteConfig.contactEmail}`} className="text-primary underline">{siteConfig.contactEmail}</a></p>
      </div>
    </>
  );
}

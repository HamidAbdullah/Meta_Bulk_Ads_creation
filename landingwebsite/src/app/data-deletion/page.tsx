import { PageHeader } from '@/components/marketing/page-header';
import { createMetadata } from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';
import Link from 'next/link';

export const metadata = createMetadata({
  title: 'Data Deletion',
  description: 'How to request deletion of your Meta Ad Studio account and associated data.',
  path: '/data-deletion',
});

export default function DataDeletionPage() {
  return (
    <>
      <PageHeader
        title="Data deletion instructions"
        description="How to remove your account and data from Meta Ad Studio."
      />
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 text-muted-foreground [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_ol]:mt-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-3 [&_p]:mt-4 [&_p]:leading-relaxed">
        <p>
          In compliance with Meta Platform Terms, users may request deletion of data stored by {siteConfig.name}.
        </p>
        <h2>How to request deletion</h2>
        <ol>
          <li>Log in to your {siteConfig.name} account at the <Link href="/login" className="text-primary underline">app</Link>.</li>
          <li>Open Settings → Profile and choose <strong>Delete my account</strong>, then confirm the request.</li>
          <li>For a Meta-initiated request, use the configured Meta data-deletion callback or email <a href={`mailto:${siteConfig.contactEmail}`} className="text-primary underline">{siteConfig.contactEmail}</a> with subject &quot;Data Deletion Request&quot;.</li>
          <li>Application access is revoked immediately; support requests are completed within 30 days where manual retention review is required.</li>
        </ol>
        <h2>What we delete</h2>
        <ul className="mt-4 list-disc pl-6 space-y-2">
          <li>User account identity and personal profile fields</li>
          <li>Encrypted Meta/Facebook access tokens</li>
          <li>Facebook-linked provider and synced personal connection records</li>
          <li>Shared workspace records remain where required for other organization members or audit obligations</li>
        </ul>
        <h2>Meta data</h2>
        <p>
          Deleting data in {siteConfig.name} does not delete ads or campaigns already published to Meta.
          Manage those directly in Meta Ads Manager.
        </p>
      </div>
    </>
  );
}

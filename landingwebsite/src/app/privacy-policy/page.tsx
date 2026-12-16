import { PageHeader } from '@/components/marketing/page-header';
import { createMetadata } from '@/lib/seo';
import { siteConfig } from '@/lib/site-config';

export const metadata = createMetadata({
  title: 'Privacy Policy',
  path: '/privacy-policy',
});

export default function PrivacyPolicyPage() {
  return (
    <>
      <PageHeader title="Privacy Policy" description={`Last updated: ${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`} />
      <LegalContent>
        <p>
          {siteConfig.name} (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) respects your privacy. This policy describes how we collect,
          use, and protect information when you use our website and SaaS application.
        </p>
        <h2>Information we collect</h2>
        <ul>
          <li>Account information supplied by your Facebook identity provider</li>
          <li>Meta/Facebook OAuth tokens (encrypted at rest) to sync ad accounts</li>
          <li>Creative files uploaded for bulk ad creation</li>
          <li>Usage data and analytics (when enabled)</li>
          <li>Lead form submissions (newsletter, contact, demo requests)</li>
        </ul>
        <h2>How we use information</h2>
        <p>We use your information to provide the service, sync Meta assets, process bulk uploads, improve the platform, and communicate with you about your account.</p>
        <h2>Data security</h2>
        <p>Meta access tokens are encrypted using AES-256-GCM. Organization workspaces are tenant-isolated.</p>
        <h2>Third parties</h2>
        <p>We integrate with Meta (Facebook) APIs for ad management. Analytics providers (Google Analytics, Meta Pixel, PostHog) are optional and configured via environment variables.</p>
        <h2>Contact</h2>
        <p>Questions: <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a></p>
      </LegalContent>
    </>
  );
}

function LegalContent({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 text-muted-foreground [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-2 [&_p]:mt-4 [&_p]:leading-relaxed [&_a]:text-primary [&_a]:underline">
      {children}
    </div>
  );
}

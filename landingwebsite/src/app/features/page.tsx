import { PageHeader } from '@/components/marketing/page-header';
import { createMetadata } from '@/lib/seo';
import {
  CheckCircle2,
  Facebook,
  FolderUp,
  Layers,
  Shield,
  Target,
  Upload,
  Users,
  Zap,
} from 'lucide-react';

export const metadata = createMetadata({
  title: 'Features',
  description: 'Bulk upload, campaign builder, Meta sync, organization workspaces, and real-time progress — everything you need to scale Meta ads.',
  path: '/features',
});

const featureGroups = [
  {
    title: 'Bulk creation',
    features: [
      { icon: Upload, name: 'Bulk Upload Engine', desc: 'Upload entire folder structures with square, story, and landscape formats grouped automatically.' },
      { icon: CheckCircle2, name: 'Creative Validation', desc: 'Validate filenames, required folders, and campaign objective compatibility before launch.' },
      { icon: Zap, name: 'Real-Time Progress', desc: 'Track every creative and ad through WebSocket-powered job progress.' },
    ],
  },
  {
    title: 'Campaign management',
    features: [
      { icon: Target, name: 'Campaign Builder', desc: 'Create campaigns on Meta with CBO/ABO strategies and special ad categories.' },
      { icon: Layers, name: 'Ad Set Builder', desc: 'Configure optimization goals, budgets, targeting, and conversion events.' },
      { icon: FolderUp, name: 'Creative Groups', desc: 'Organize multi-format assets per ad with clear indexing.' },
    ],
  },
  {
    title: 'Meta integration',
    features: [
      { icon: Facebook, name: 'Facebook Login', desc: 'Secure OAuth connection — no manual token management for most users.' },
      { icon: Layers, name: 'Meta Account Sync', desc: 'Live sync of ad accounts, pages, Instagram, and business managers.' },
      { icon: Users, name: 'Multi Account Management', desc: 'Switch between ad accounts and filter all metrics by account.' },
    ],
  },
  {
    title: 'Team & security',
    features: [
      { icon: Users, name: 'Organization Workspaces', desc: 'Tenant-isolated workspaces with role-based permissions.' },
      { icon: Shield, name: 'Secure Token Storage', desc: 'AES-256-GCM encryption for Meta access tokens at rest.' },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHeader
        title="Features built for scale"
        description="Every tool you need to replace manual Ads Manager workflows with a streamlined bulk creation pipeline."
      />
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="space-y-16">
          {featureGroups.map((group) => (
            <section key={group.title}>
              <h2 className="text-2xl font-bold">{group.title}</h2>
              <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {group.features.map((f) => (
                  <div key={f.name} className="glass rounded-2xl p-6">
                    <f.icon className="h-8 w-8 text-primary" />
                    <h3 className="mt-4 font-semibold">{f.name}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

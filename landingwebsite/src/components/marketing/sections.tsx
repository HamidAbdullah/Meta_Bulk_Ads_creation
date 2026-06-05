'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Facebook,
  FolderUp,
  Layers,
  Play,
  Repeat,
  Shield,
  ShoppingBag,
  Sparkles,
  Target,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProductMockup, ScreenshotShowcase } from '@/components/marketing/product-mockup';
import { LeadForm } from '@/components/marketing/lead-form';
import { homepageFaq } from '@/content/faq';
import { appLoginUrl } from '@/lib/utils';

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.5 },
};

export function HeroSection() {
  return (
    <section className="relative overflow-hidden pt-28 pb-20 sm:pt-36 sm:pb-28">
      <div className="bg-mesh absolute inset-0 -z-10" />
      <div className="absolute inset-0 -z-10 bg-grid-pattern bg-grid opacity-30" />

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <motion.div {...fadeUp} className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm text-primary">
            <Sparkles className="h-4 w-4" />
            Bulk Meta Ads Creation Platform
          </motion.div>

          <motion.h1 {...fadeUp} transition={{ delay: 0.05 }} className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
            Create Hundreds of Meta Ads in{' '}
            <span className="text-gradient">Minutes</span>
          </motion.h1>

          <motion.p {...fadeUp} transition={{ delay: 0.1 }} className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
            Connect your Meta account, upload creatives in bulk, and launch campaigns faster than ever.
          </motion.p>

          <motion.div {...fadeUp} transition={{ delay: 0.15 }} className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Button href={appLoginUrl('/login')} external size="lg">
              Start Free Trial <ArrowRight className="h-4 w-4" />
            </Button>
            <Button href="/contact?demo=1" variant="secondary" size="lg">
              <Play className="h-4 w-4" /> Watch Demo
            </Button>
          </motion.div>
        </div>

        <div className="mt-16">
          <ProductMockup />
        </div>
      </div>
    </section>
  );
}

export function ProblemSection() {
  const pains = [
    { icon: Clock, title: 'Manual ad creation', desc: 'Hours spent duplicating ads one by one in Ads Manager.' },
    { icon: Repeat, title: 'Repetitive uploads', desc: 'Same creative sets uploaded repeatedly across campaigns.' },
    { icon: Users, title: 'Agency scaling issues', desc: 'Teams bottlenecked when client volume spikes.' },
    { icon: Target, title: 'Ads Manager inefficiencies', desc: 'No bulk workflow for multi-format creative launches.' },
  ];

  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold sm:text-4xl">Meta ads at scale shouldn&apos;t feel like manual labor</h2>
          <p className="mt-4 text-muted-foreground">Performance teams lose days to workflows that should take minutes.</p>
        </div>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {pains.map((item, i) => (
            <motion.div key={item.title} {...fadeUp} transition={{ delay: i * 0.08 }} className="glass rounded-2xl p-6">
              <item.icon className="h-8 w-8 text-primary" />
              <h3 className="mt-4 font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{item.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SolutionSection() {
  const steps = [
    { icon: Facebook, label: 'Connect Meta' },
    { icon: Target, label: 'Select Campaign' },
    { icon: FolderUp, label: 'Upload Creative Folders' },
    { icon: Zap, label: 'Launch Hundreds of Ads' },
  ];

  return (
    <section className="border-y border-border bg-card/30 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold sm:text-4xl">One workflow. Hundreds of ads.</h2>
          <p className="mt-4 text-muted-foreground">Replace fragmented tools with a purpose-built bulk creation engine.</p>
        </div>
        <div className="mt-14 flex flex-col items-center gap-4 lg:flex-row lg:justify-between">
          {steps.map((step, i) => (
            <motion.div key={step.label} {...fadeUp} transition={{ delay: i * 0.1 }} className="flex flex-col items-center text-center lg:flex-1">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <step.icon className="h-8 w-8" />
              </div>
              <p className="mt-4 font-medium">{step.label}</p>
              {i < steps.length - 1 ? (
                <ArrowRight className="mt-4 hidden h-5 w-5 text-muted-foreground lg:block lg:absolute lg:opacity-0" />
              ) : null}
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FeaturesSection() {
  const features = [
    { icon: Upload, title: 'Bulk Upload Engine', desc: 'Upload entire creative folders with automatic grouping.' },
    { icon: Target, title: 'Campaign Builder', desc: 'Create and sync campaigns directly from the platform.' },
    { icon: Layers, title: 'Ad Set Builder', desc: 'Configure targeting, budgets, and conversion settings.' },
    { icon: CheckCircle2, title: 'Creative Validation', desc: 'Catch missing assets and format issues before launch.' },
    { icon: RefreshCwIcon, title: 'Meta Account Sync', desc: 'Live sync of ad accounts, pages, and businesses.' },
    { icon: Facebook, title: 'Facebook Login', desc: 'Secure OAuth — no manual token copying required.' },
    { icon: Building2, title: 'Organization Workspaces', desc: 'Tenant-isolated workspaces for teams and agencies.' },
    { icon: Users, title: 'Multi Account Management', desc: 'Switch ad accounts and filter metrics instantly.' },
    { icon: ActivityIcon, title: 'Real-Time Progress', desc: 'WebSocket-powered job tracking as ads publish.' },
    { icon: Shield, title: 'Secure Token Storage', desc: 'AES-256 encrypted Meta tokens at rest.' },
  ];

  return (
    <section id="features" className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold sm:text-4xl">Everything you need to scale Meta ads</h2>
          <p className="mt-4 text-muted-foreground">
            Built for agencies and media buyers who outgrew Ads Manager.
          </p>
        </div>
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <motion.div key={f.title} {...fadeUp} transition={{ delay: (i % 6) * 0.05 }} className="glass group rounded-2xl p-6 transition-colors hover:border-primary/40">
              <f.icon className="h-7 w-7 text-primary transition-transform group-hover:scale-110" />
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </motion.div>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Button href="/features" variant="secondary">
            Explore all features <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

function RefreshCwIcon(props: React.ComponentProps<'svg'>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function ActivityIcon(props: React.ComponentProps<'svg'>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

export function HowItWorksSection() {
  const steps = [
    { n: '01', title: 'Connect Facebook', desc: 'Sign in with Facebook to sync ad accounts and pages securely.' },
    { n: '02', title: 'Select Ad Account', desc: 'Choose the Meta ad account and campaign/ad set for your launch.' },
    { n: '03', title: 'Upload Creatives', desc: 'Drop folders with square, story, and landscape formats — we validate everything.' },
    { n: '04', title: 'Launch Ads', desc: 'Publish hundreds of ads with real-time progress tracking.' },
  ];

  return (
    <section className="border-y border-border bg-card/30 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">How it works</h2>
        <div className="mt-14 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, i) => (
            <motion.div key={step.n} {...fadeUp} transition={{ delay: i * 0.1 }}>
              <span className="text-4xl font-bold text-primary/30">{step.n}</span>
              <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{step.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function UseCasesSection() {
  const cases = [
    { icon: Building2, title: 'Agency', desc: 'Launch client campaigns 10× faster with bulk uploads and workspace isolation.' },
    { icon: ShoppingBag, title: 'E-commerce Brand', desc: 'Test hundreds of product creatives across campaigns without burnout.' },
    { icon: Target, title: 'Media Buyer', desc: 'Scale winning creative angles across ad sets in one job.' },
    { icon: Users, title: 'Freelancer', desc: 'Deliver enterprise-level output without enterprise-level headcount.' },
  ];

  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">Built for how you work</h2>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {cases.map((c, i) => (
            <motion.div key={c.title} {...fadeUp} transition={{ delay: i * 0.08 }} className="glass rounded-2xl p-6 text-center">
              <c.icon className="mx-auto h-10 w-10 text-primary" />
              <h3 className="mt-4 font-semibold">{c.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{c.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ScreenshotsSection() {
  return (
    <section className="border-y border-border bg-card/30 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold sm:text-4xl">See Meta Ad Studio in action</h2>
          <p className="mt-4 text-muted-foreground">A polished interface designed for speed and clarity.</p>
        </div>
        <div className="mt-14">
          <ScreenshotShowcase />
        </div>
      </div>
    </section>
  );
}

export function TestimonialsSection() {
  const testimonials = [
    { quote: 'We cut our launch time from a full day to under an hour. Game changer for our media team.', name: 'Sarah Chen', role: 'Media Director', company: 'Velocity Agency' },
    { quote: 'Bulk validation alone saved us from countless failed uploads. The ROI was immediate.', name: 'Marcus Webb', role: 'Performance Lead', company: 'Scale Commerce' },
    { quote: 'Finally a tool built for how agencies actually work with Meta. Not another generic ad tool.', name: 'Elena Rodriguez', role: 'Founder', company: 'Bright Paid' },
  ];

  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">Trusted by performance teams</h2>
        <p className="mt-4 text-center text-sm text-muted-foreground">Placeholder testimonials — ready for real customer reviews.</p>
        <div className="mt-14 grid gap-6 lg:grid-cols-3">
          {testimonials.map((t, i) => (
            <motion.blockquote key={t.name} {...fadeUp} transition={{ delay: i * 0.1 }} className="glass rounded-2xl p-6">
              <p className="text-muted-foreground">&ldquo;{t.quote}&rdquo;</p>
              <footer className="mt-6 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/20 text-sm font-bold text-primary">
                  {t.name.split(' ').map((n) => n[0]).join('')}
                </div>
                <div>
                  <cite className="not-italic font-semibold">{t.name}</cite>
                  <p className="text-xs text-muted-foreground">{t.role}, {t.company}</p>
                </div>
              </footer>
            </motion.blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  return (
    <section className="border-y border-border bg-card/30 py-20 sm:py-28">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">Frequently asked questions</h2>
        <div className="mt-12 space-y-4">
          {homepageFaq.map((item, i) => (
            <motion.details key={item.question} {...fadeUp} transition={{ delay: i * 0.05 }} className="glass group rounded-xl p-5">
              <summary className="cursor-pointer list-none font-medium marker:content-none [&::-webkit-details-marker]:hidden">
                {item.question}
              </summary>
              <p className="mt-3 text-sm text-muted-foreground">{item.answer}</p>
            </motion.details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CtaSection() {
  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <motion.div {...fadeUp} className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-violet-600 to-cyan-500 p-10 text-center text-white sm:p-16">
          <div className="absolute inset-0 bg-[url('/grid.svg')] opacity-20" />
          <div className="relative">
            <h2 className="text-3xl font-bold sm:text-4xl">Start scaling your Meta ads today</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/80">
              Join agencies and media buyers who launch hundreds of ads in minutes, not hours.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Link
                href={appLoginUrl('/login')}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-8 font-medium text-primary shadow-lg transition hover:bg-white/90"
              >
                Get Started <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/pricing" className="inline-flex h-12 items-center rounded-lg border border-white/30 px-8 font-medium transition hover:bg-white/10">
                View pricing
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export function WaitlistSection() {
  return (
    <section className="pb-20">
      <div className="mx-auto max-w-xl px-4 text-center sm:px-6">
        <h3 className="text-xl font-semibold">Join the waitlist</h3>
        <p className="mt-2 text-sm text-muted-foreground">Get early access to new features and agency tools.</p>
        <div className="mt-6">
          <LeadForm type="waitlist" />
        </div>
      </div>
    </section>
  );
}

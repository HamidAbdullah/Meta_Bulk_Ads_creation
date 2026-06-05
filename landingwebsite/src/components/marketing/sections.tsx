'use client';

import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Facebook,
  FolderUp,
  Layers,
  Play,
  RefreshCw,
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
import { AuroraBackground } from '@/components/marketing/aurora-background';
import { SectionHeader } from '@/components/marketing/section-header';
import { homepageFaq } from '@/content/faq';
import { appLoginUrl } from '@/lib/utils';

const TRUST_ITEMS = [
  'Bulk creative upload',
  'Real-time job tracking',
  'Meta OAuth secure',
  'Agency workspaces',
  'Multi ad accounts',
  'AES-256 encryption',
];

export function HeroSection() {
  return (
    <section className="relative overflow-hidden pt-24 pb-16 sm:pt-28 sm:pb-24 lg:pt-32 lg:pb-28">
      <AuroraBackground />
      <div className="bg-mesh absolute inset-0 -z-10" />

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col items-center gap-12 lg:gap-16">
          {/* Copy block — centered, max-width controlled */}
          <div className="flex w-full max-w-4xl flex-col items-center text-center">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="section-label mb-6"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Bulk Meta Ads Platform
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.05 }}
              className="text-balance text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl xl:text-[4rem]"
            >
              Create hundreds of Meta ads in{' '}
              <span className="text-gradient">minutes</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.12 }}
              className="mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl"
            >
              Connect your Meta account, upload creatives in bulk, and launch campaigns faster than ever.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="mt-10 flex w-full max-w-md flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:items-center sm:justify-center"
            >
              <Button href={appLoginUrl('/login')} external size="lg" pill className="w-full sm:w-auto">
                Start Free Trial
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Button>
              <Button href="/contact?demo=1" variant="secondary" size="lg" pill className="w-full sm:w-auto">
                <Play className="h-4 w-4 shrink-0 fill-current" />
                Watch Demo
              </Button>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.35 }}
              className="mt-10 grid w-full max-w-lg grid-cols-3 gap-4 border-t border-border/60 pt-8 sm:max-w-2xl sm:grid-cols-3 sm:gap-8"
            >
              {[
                { value: '10×', label: 'Faster launches' },
                { value: '500+', label: 'Ads per job' },
                { value: '98%', label: 'Success rate' },
              ].map((stat) => (
                <div key={stat.label} className="text-center">
                  <p className="text-2xl font-bold tabular-nums text-gradient sm:text-3xl">{stat.value}</p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">{stat.label}</p>
                </div>
              ))}
            </motion.div>
          </div>

          <ProductMockup />
        </div>
      </div>

      <TrustMarquee />
    </section>
  );
}

function TrustMarquee() {
  const items = [...TRUST_ITEMS, ...TRUST_ITEMS];

  return (
    <div className="relative mt-16 overflow-hidden border-y border-border/50 bg-card/30 py-4 sm:mt-20">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-background to-transparent" />
      <div className="flex w-max animate-marquee items-center gap-10">
        {items.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="inline-flex shrink-0 items-center gap-2 text-sm font-medium text-muted-foreground"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ProblemSection() {
  const pains = [
    { icon: Clock, title: 'Manual ad creation', desc: 'Hours duplicating ads one by one in Ads Manager.', color: 'from-orange-500/20' },
    { icon: Repeat, title: 'Repetitive uploads', desc: 'Same creative sets uploaded again and again.', color: 'from-rose-500/20' },
    { icon: Users, title: 'Agency bottlenecks', desc: 'Teams stall when client volume spikes overnight.', color: 'from-amber-500/20' },
    { icon: Target, title: 'Ads Manager gaps', desc: 'No bulk workflow for multi-format launches.', color: 'from-red-500/20' },
  ];

  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader
          label="The problem"
          title="Meta ads at scale shouldn't feel like manual labor"
          description="Performance teams lose days to workflows that should take minutes."
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {pains.map((item, i) => (
            <motion.div
              key={item.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              whileHover={{ y: -4 }}
              className="group glass relative overflow-hidden rounded-2xl p-6"
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${item.color} to-transparent opacity-0 transition-opacity group-hover:opacity-100`} />
              <div className="relative">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <item.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-semibold leading-snug">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SolutionSection() {
  const steps = [
    { icon: Facebook, label: 'Connect Meta', num: '1' },
    { icon: Target, label: 'Select Campaign', num: '2' },
    { icon: FolderUp, label: 'Upload Folders', num: '3' },
    { icon: Zap, label: 'Launch Ads', num: '4' },
  ];

  return (
    <section className="relative overflow-hidden border-y border-border/60 bg-card/20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader
          label="The solution"
          title={
            <>
              One workflow.{' '}
              <span className="text-gradient">Hundreds of ads.</span>
            </>
          }
          description="Replace fragmented tools with a purpose-built bulk creation engine."
        />

        <div className="relative mt-16">
          <div className="absolute left-0 right-0 top-1/2 hidden h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-primary/30 to-transparent lg:block" />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {steps.map((step, i) => (
              <motion.div
                key={step.label}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="relative flex flex-col items-center text-center"
              >
                <div className="relative">
                  <div className="flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/20 to-violet-500/10 shadow-lg shadow-primary/10">
                    <step.icon className="h-7 w-7 text-primary" />
                  </div>
                  <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                    {step.num}
                  </span>
                </div>
                <p className="mt-4 text-sm font-semibold leading-snug sm:text-base">{step.label}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function FeaturesSection() {
  const bento = [
    { icon: Upload, title: 'Bulk Upload Engine', desc: 'Upload entire creative folders with automatic grouping.', large: true },
    { icon: CheckCircle2, title: 'Creative Validation', desc: 'Catch missing assets before launch.', large: false },
    { icon: Target, title: 'Campaign Builder', desc: 'Create and sync campaigns on Meta.', large: false },
    { icon: Layers, title: 'Ad Set Builder', desc: 'Targeting, budgets, conversion events.', large: false },
    { icon: RefreshCw, title: 'Meta Account Sync', desc: 'Live sync of accounts, pages & businesses.', large: true },
    { icon: Facebook, title: 'Facebook Login', desc: 'Secure OAuth — no manual tokens.', large: false },
    { icon: Building2, title: 'Org Workspaces', desc: 'Tenant-isolated team workspaces.', large: false },
    { icon: Users, title: 'Multi Account', desc: 'Switch accounts instantly.', large: false },
    { icon: Activity, title: 'Real-Time Progress', desc: 'WebSocket job tracking.', large: false },
    { icon: Shield, title: 'Encrypted Tokens', desc: 'AES-256 at rest.', large: false },
  ];

  return (
    <section id="features" className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader
          label="Features"
          title="Everything you need to scale Meta ads"
          description="Built for agencies and media buyers who outgrew Ads Manager."
        />

        <div className="mt-14 grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {bento.map((f, i) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, scale: 0.98 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: (i % 4) * 0.05 }}
              whileHover={{ scale: 1.02 }}
              className={`group glass flex flex-col rounded-2xl p-5 sm:p-6 ${
                f.large ? 'sm:col-span-2 lg:min-h-[160px]' : ''
              }`}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary transition-transform group-hover:scale-110">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-semibold leading-snug">{f.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
            </motion.div>
          ))}
        </div>

        <div className="mt-12 flex justify-center">
          <Button href="/features" variant="secondary" pill size="lg">
            Explore all features
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Button>
        </div>
      </div>
    </section>
  );
}

export function HowItWorksSection() {
  const steps = [
    { n: '01', title: 'Connect Facebook', desc: 'Sign in with Facebook to sync ad accounts and pages securely.' },
    { n: '02', title: 'Select Ad Account', desc: 'Choose the Meta ad account and campaign/ad set for your launch.' },
    { n: '03', title: 'Upload Creatives', desc: 'Drop square, story & landscape folders — we validate everything.' },
    { n: '04', title: 'Launch Ads', desc: 'Publish hundreds of ads with real-time progress tracking.' },
  ];

  return (
    <section className="border-y border-border/60 bg-card/20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader label="How it works" title="Four steps to bulk launch" />
        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {steps.map((step, i) => (
            <motion.div
              key={step.n}
              initial={{ opacity: 0, x: -12 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="gradient-border"
            >
              <div className="gradient-border-inner p-6">
                <span className="text-3xl font-bold tabular-nums text-primary/40">{step.n}</span>
                <h3 className="mt-3 text-lg font-semibold leading-snug">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function UseCasesSection() {
  const cases = [
    { icon: Building2, title: 'Agency', desc: 'Launch client campaigns 10× faster with bulk uploads.', gradient: 'from-violet-500/15' },
    { icon: ShoppingBag, title: 'E-commerce', desc: 'Test hundreds of product creatives without burnout.', gradient: 'from-cyan-500/15' },
    { icon: Target, title: 'Media Buyer', desc: 'Scale winning angles across ad sets in one job.', gradient: 'from-primary/15' },
    { icon: Users, title: 'Freelancer', desc: 'Enterprise output without enterprise headcount.', gradient: 'from-emerald-500/15' },
  ];

  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader label="Use cases" title="Built for how you work" />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {cases.map((c, i) => (
            <motion.div
              key={c.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              whileHover={{ y: -6 }}
              className={`glass flex flex-col items-center rounded-2xl bg-gradient-to-b ${c.gradient} to-transparent p-6 text-center`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <c.icon className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-semibold">{c.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ScreenshotsSection() {
  return (
    <section className="border-y border-border/60 bg-card/20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader
          label="Product"
          title="See Meta Ad Studio in action"
          description="A polished interface designed for speed and clarity."
        />
        <div className="mt-14">
          <ScreenshotShowcase />
        </div>
      </div>
    </section>
  );
}

export function TestimonialsSection() {
  const testimonials = [
    { quote: 'We cut launch time from a full day to under an hour. Game changer.', name: 'Sarah Chen', role: 'Media Director', company: 'Velocity Agency' },
    { quote: 'Bulk validation saved us from countless failed uploads. Immediate ROI.', name: 'Marcus Webb', role: 'Performance Lead', company: 'Scale Commerce' },
    { quote: 'Finally a tool built for how agencies actually work with Meta.', name: 'Elena Rodriguez', role: 'Founder', company: 'Bright Paid' },
  ];

  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeader
          label="Testimonials"
          title="Trusted by performance teams"
          description="Placeholder reviews — ready for real customer stories."
        />
        <div className="mt-14 grid gap-5 lg:grid-cols-3">
          {testimonials.map((t, i) => (
            <motion.blockquote
              key={t.name}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="glass flex h-full flex-col rounded-2xl p-6"
            >
              <div className="mb-4 flex gap-0.5 text-primary">
                {[1, 2, 3, 4, 5].map((s) => (
                  <span key={s} className="text-sm">★</span>
                ))}
              </div>
              <p className="flex-1 text-sm leading-relaxed text-muted-foreground sm:text-base">
                &ldquo;{t.quote}&rdquo;
              </p>
              <footer className="mt-6 flex items-center gap-3 border-t border-border/50 pt-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-500 text-xs font-bold text-white">
                  {t.name.split(' ').map((n) => n[0]).join('')}
                </div>
                <div className="min-w-0 text-left">
                  <cite className="not-italic font-semibold">{t.name}</cite>
                  <p className="truncate text-xs text-muted-foreground">
                    {t.role}, {t.company}
                  </p>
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
    <section className="border-y border-border/60 bg-card/20 py-20 sm:py-28">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <SectionHeader label="FAQ" title="Frequently asked questions" />
        <div className="mt-12 space-y-3">
          {homepageFaq.map((item, i) => (
            <motion.details
              key={item.question}
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              className="group glass rounded-xl [&[open]]:ring-1 [&[open]]:ring-primary/20"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-medium [&::-webkit-details-marker]:hidden">
                <span className="text-left leading-snug">{item.question}</span>
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <p className="border-t border-border/40 px-5 pb-5 pt-0 text-sm leading-relaxed text-muted-foreground">
                <span className="block pt-4">{item.answer}</span>
              </p>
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
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          className="relative overflow-hidden rounded-3xl"
        >
          <div className="absolute inset-0 bg-gradient-to-br from-primary via-violet-600 to-cyan-500" />
          <div className="noise-overlay absolute inset-0 opacity-30" />
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-20 -left-20 h-64 w-64 rounded-full bg-cyan-400/20 blur-3xl" />

          <div className="relative px-6 py-14 text-center sm:px-12 sm:py-20">
            <h2 className="text-balance text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
              Start scaling your Meta ads today
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
              Join agencies and media buyers who launch hundreds of ads in minutes, not hours.
            </p>
            <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:justify-center">
              <a
                href={appLoginUrl('/login')}
                className="inline-flex h-12 min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-8 text-base font-semibold text-primary shadow-xl transition hover:bg-white/95 active:scale-[0.98] sm:w-auto"
              >
                Get Started
                <ArrowRight className="h-4 w-4 shrink-0" />
              </a>
              <Button href="/pricing" variant="glow" size="lg" pill className="w-full sm:w-auto">
                View pricing
              </Button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export function WaitlistSection() {
  return (
    <section className="pb-24 pt-4">
      <div className="mx-auto max-w-lg px-4 sm:px-6">
        <div className="glass rounded-2xl p-8 text-center">
          <h3 className="text-xl font-bold">Join the waitlist</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Early access to agency tools and new features.
          </p>
          <div className="mt-6">
            <LeadForm type="waitlist" />
          </div>
        </div>
      </div>
    </section>
  );
}

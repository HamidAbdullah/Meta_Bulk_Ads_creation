import Link from 'next/link';
import { ArrowRight, Megaphone, Rocket, Upload, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const actions = [
  {
    href: '/campaigns/new',
    title: 'Create campaign',
    description: 'Start a new Meta campaign and define the campaign-level budget strategy.',
    icon: Megaphone,
    cta: 'Open Campaign Builder',
  },
  {
    href: '/campaigns/new?createAdSet=1',
    title: 'Create campaign + ad set',
    description: 'Jump straight into a campaign flow with ad set setup expanded and ready.',
    icon: Wand2,
    cta: 'Open Guided Builder',
  },
  {
    href: '/upload-job?fresh=1',
    title: 'Launch bulk creatives',
    description: 'Upload creatives and attach them to an existing campaign and ad set.',
    icon: Upload,
    cta: 'Open Upload Wizard',
  },
];

/** PDD Launch entry — temporary hub until the full 4-step launch flow lands. */
export default function LaunchPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-[#1877F2]/10 via-background to-violet-500/10 p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[#1877F2]/20 bg-[#1877F2]/8 px-3 py-1 text-xs font-medium text-[#1877F2]">
              <Rocket className="h-3.5 w-3.5" />
              Launch workspace
            </div>
            <div className="space-y-2">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Launch campaigns without hunting for the right screen</h1>
              <p className="max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
                Campaign creation, ad set setup, and bulk creative upload all start here. Pick the flow that matches what you want to do next.
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:w-[22rem]">
            <div className="rounded-xl border border-border/60 bg-background/80 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Fast path</p>
              <p className="mt-2 text-sm font-medium">Need to upload ads to an existing structure?</p>
              <Button asChild className="mt-4 w-full bg-[#1877F2] hover:bg-[#166fe0]">
                <Link href="/upload-job?fresh=1">Go to Upload Wizard</Link>
              </Button>
            </div>
            <div className="rounded-xl border border-border/60 bg-background/80 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Setup path</p>
              <p className="mt-2 text-sm font-medium">Need a fresh campaign or ad set first?</p>
              <Button asChild variant="outline" className="mt-4 w-full">
                <Link href="/campaigns/new?createAdSet=1">Build campaign first</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <Card
              key={action.href}
              className="group flex h-full flex-col border-border/70 bg-card/60 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1877F2]/30 hover:shadow-lg"
            >
              <CardHeader className="space-y-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1877F2]/10 text-[#1877F2]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <CardTitle className="text-lg">{action.title}</CardTitle>
                  <CardDescription className="text-sm leading-6">{action.description}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="mt-auto">
                <Button asChild variant="outline" className="w-full justify-between group-hover:border-[#1877F2]/35">
                  <Link href={action.href}>
                    {action.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </div>
  );
}

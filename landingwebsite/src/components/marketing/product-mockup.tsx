'use client';

import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  ImageIcon,
  Layers,
  Megaphone,
  Upload,
} from 'lucide-react';

export function ProductMockup() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 32, rotateX: 8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      className="relative mx-auto w-full max-w-4xl [perspective:1200px]"
    >
      <div className="absolute -inset-6 rounded-[2rem] bg-gradient-to-r from-primary/30 via-violet-500/25 to-cyan-400/25 blur-3xl" />

      <div className="gradient-border shadow-2xl shadow-primary/10">
        <div className="gradient-border-inner overflow-hidden">
          <div className="flex items-center gap-3 border-b border-border/60 bg-secondary/30 px-4 py-3">
            <div className="flex shrink-0 gap-1.5">
              <span className="h-3 w-3 rounded-full bg-red-400/90" />
              <span className="h-3 w-3 rounded-full bg-amber-400/90" />
              <span className="h-3 w-3 rounded-full bg-emerald-400/90" />
            </div>
            <span className="flex-1 text-center text-xs font-medium text-muted-foreground">
              app.metaadstudio.com — Dashboard
            </span>
          </div>

          <div className="grid md:grid-cols-[190px_1fr]">
            <aside className="hidden border-r border-border/50 bg-card/40 p-4 md:block">
              <div className="mb-5 flex items-center gap-2.5 text-sm font-semibold">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-[10px] font-bold text-primary-foreground">
                  MAS
                </span>
                <span className="truncate">Meta Ad Studio</span>
              </div>
              <nav className="space-y-0.5">
                {[
                  { icon: BarChart3, label: 'Dashboard', active: true },
                  { icon: Megaphone, label: 'Campaigns' },
                  { icon: Upload, label: 'Upload jobs' },
                  { icon: ImageIcon, label: 'Creatives' },
                  { icon: Layers, label: 'Meta assets' },
                ].map(({ icon: Icon, label, active }) => (
                  <div
                    key={label}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
                      active ? 'bg-primary/15 font-medium text-primary' : 'text-muted-foreground'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </div>
                ))}
              </nav>
            </aside>

            <main className="p-4 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold leading-tight">Dashboard</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">Act_123456789 · All accounts</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  Meta connected
                </span>
              </div>

              <div className="mb-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                {[
                  { label: 'Upload jobs', value: '24' },
                  { label: 'Ads created', value: '1,842' },
                  { label: 'Success rate', value: '98.2%' },
                  { label: 'Ad accounts', value: '6' },
                ].map((stat) => (
                  <div key={stat.label} className="glass rounded-xl p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {stat.label}
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums">{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className="glass rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">Bulk upload in progress</span>
                  <Activity className="h-4 w-4 shrink-0 animate-pulse text-primary" />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">Summer Sale — 120 creatives</span>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">78%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-secondary">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-primary via-violet-500 to-cyan-400"
                      initial={{ width: '0%' }}
                      animate={{ width: '78%' }}
                      transition={{ duration: 1.8, delay: 0.4, ease: 'easeOut' }}
                    />
                  </div>
                </div>
              </div>
            </main>
          </div>
        </div>
      </div>

      <motion.div
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        className="glass absolute -right-2 top-12 hidden w-44 rounded-2xl p-4 shadow-xl lg:block xl:-right-8"
      >
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Validated</p>
        <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-500">120/120</p>
      </motion.div>

      <motion.div
        animate={{ y: [0, 12, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="glass absolute -left-2 bottom-6 hidden w-40 rounded-2xl p-4 shadow-xl lg:block xl:-left-8"
      >
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Synced</p>
        <p className="mt-1 text-sm font-bold">6 ad accounts</p>
      </motion.div>
    </motion.div>
  );
}

export function ScreenshotShowcase() {
  const panels = [
    {
      title: 'Dashboard',
      desc: 'Track jobs, success rates, and account health.',
      gradient: 'from-blue-500/30 via-primary/10 to-transparent',
      span: '',
    },
    {
      title: 'Bulk Upload',
      desc: 'Drag creative folders and validate in seconds.',
      gradient: 'from-violet-500/30 via-purple-500/10 to-transparent',
      span: 'lg:col-span-1',
    },
    {
      title: 'Meta Assets',
      desc: 'Sync ad accounts, pages & Instagram.',
      gradient: 'from-cyan-500/30 via-teal-500/10 to-transparent',
      span: '',
    },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
      {panels.map((panel, i) => (
        <motion.div
          key={panel.title}
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.1, duration: 0.5 }}
          whileHover={{ y: -4 }}
          className={`group gradient-border ${panel.span}`}
        >
          <div className="gradient-border-inner overflow-hidden">
            <div className={`aspect-[4/3] bg-gradient-to-br ${panel.gradient} p-4`}>
              <div className="flex h-full flex-col rounded-xl border border-border/40 bg-card/90 p-3 shadow-inner">
                <div className="mb-3 flex gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-primary/40" />
                  <div className="h-2 w-8 rounded-full bg-secondary" />
                </div>
                <div className="flex-1 space-y-2">
                  <div className="h-9 rounded-lg bg-secondary/70" />
                  <div className="grid flex-1 grid-cols-3 gap-2">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="rounded-lg bg-secondary/50 transition-colors group-hover:bg-primary/15"
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="border-t border-border/40 p-5">
              <h3 className="font-semibold">{panel.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{panel.desc}</p>
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

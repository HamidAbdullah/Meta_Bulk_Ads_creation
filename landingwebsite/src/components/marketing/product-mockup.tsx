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

/** CSS product mockup inspired by the Meta Ad Studio SaaS UI */
export function ProductMockup() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.2 }}
      className="relative mx-auto w-full max-w-4xl"
    >
      <div className="absolute -inset-4 rounded-3xl bg-gradient-to-r from-primary/20 via-violet-500/20 to-cyan-400/20 blur-3xl" />
      <div className="glass-strong relative overflow-hidden rounded-2xl border shadow-2xl shadow-black/20">
        <div className="flex items-center gap-2 border-b border-border/80 bg-secondary/40 px-4 py-3">
          <div className="flex gap-1.5">
            <span className="h-3 w-3 rounded-full bg-red-400/80" />
            <span className="h-3 w-3 rounded-full bg-amber-400/80" />
            <span className="h-3 w-3 rounded-full bg-emerald-400/80" />
          </div>
          <span className="mx-auto text-xs text-muted-foreground">Meta Ad Studio — Dashboard</span>
        </div>

        <div className="grid md:grid-cols-[200px_1fr]">
          <aside className="hidden border-r border-border/60 bg-card/50 p-4 md:block">
            <div className="mb-6 flex items-center gap-2 text-sm font-semibold">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-xs">MAS</span>
              Meta Ad Studio
            </div>
            <nav className="space-y-1 text-sm">
              {[
                { icon: BarChart3, label: 'Dashboard', active: true },
                { icon: Megaphone, label: 'Campaigns' },
                { icon: Upload, label: 'Upload jobs' },
                { icon: ImageIcon, label: 'Creatives' },
                { icon: Layers, label: 'Meta assets' },
              ].map(({ icon: Icon, label, active }) => (
                <div
                  key={label}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 ${active ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </div>
              ))}
            </nav>
          </aside>

          <main className="p-4 sm:p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">Dashboard</h3>
                <p className="text-xs text-muted-foreground">Act_123456789 · All accounts</p>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Meta connected
              </span>
            </div>

            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: 'Upload jobs', value: '24' },
                { label: 'Ads created', value: '1,842' },
                { label: 'Success rate', value: '98.2%' },
                { label: 'Ad accounts', value: '6' },
              ].map((stat) => (
                <div key={stat.label} className="glass rounded-xl p-3">
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                  <p className="mt-1 text-xl font-bold">{stat.value}</p>
                </div>
              ))}
            </div>

            <div className="glass rounded-xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-medium">Bulk upload in progress</span>
                <Activity className="h-4 w-4 animate-pulse text-primary" />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Summer Sale — 120 creatives</span>
                  <span>78%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-secondary">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-violet-500"
                    initial={{ width: '0%' }}
                    animate={{ width: '78%' }}
                    transition={{ duration: 1.5, delay: 0.5 }}
                  />
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>

      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        className="glass absolute -right-4 top-16 hidden w-48 rounded-xl p-3 shadow-xl lg:block"
      >
        <p className="text-xs font-medium text-muted-foreground">Creatives validated</p>
        <p className="text-2xl font-bold text-emerald-500">120/120</p>
      </motion.div>

      <motion.div
        animate={{ y: [0, 10, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="glass absolute -left-4 bottom-8 hidden w-44 rounded-xl p-3 shadow-xl lg:block"
      >
        <p className="text-xs text-muted-foreground">Meta accounts synced</p>
        <p className="font-semibold">6 ad accounts</p>
      </motion.div>
    </motion.div>
  );
}

export function ScreenshotShowcase() {
  const panels = [
    { title: 'Dashboard', desc: 'Track jobs, success rates, and account health.', accent: 'from-blue-500/20' },
    { title: 'Bulk Upload', desc: 'Drag folders of creatives and validate in seconds.', accent: 'from-violet-500/20' },
    { title: 'Meta Assets', desc: 'Sync ad accounts, pages, and Instagram in one place.', accent: 'from-cyan-500/20' },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {panels.map((panel, i) => (
        <motion.div
          key={panel.title}
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.1 }}
          className="group glass overflow-hidden rounded-2xl"
        >
          <div className={`aspect-[4/3] bg-gradient-to-br ${panel.accent} to-transparent p-4`}>
            <div className="h-full rounded-lg border border-border/60 bg-card/80 p-3 shadow-inner">
              <div className="mb-3 h-2 w-16 rounded-full bg-primary/30" />
              <div className="space-y-2">
                <div className="h-8 rounded-md bg-secondary/80" />
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="aspect-square rounded-md bg-secondary/60 group-hover:bg-primary/10 transition-colors" />
                  ))}
                </div>
                <div className="h-3 w-2/3 rounded bg-secondary/60" />
              </div>
            </div>
          </div>
          <div className="p-5">
            <h3 className="font-semibold">{panel.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{panel.desc}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { pricingPlans, type PlanId } from '@/content/pricing';
import { Button } from '@/components/ui/button';
import { appLoginUrl } from '@/lib/utils';
import { LeadForm } from '@/components/marketing/lead-form';

type LivePlan = {
  id: string;
  name: string;
  price: number;
  priceCents: number | null;
  currency: string;
  period: string;
  description: string;
  priceSource?: 'polar' | 'fallback';
};

function formatPrice(plan: { price: number; priceCents: number | null; currency: string }) {
  const amount = plan.priceCents != null ? plan.priceCents / 100 : plan.price;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: plan.currency || 'USD',
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `$${amount}`;
  }
}

export function PricingCards() {
  const [live, setLive] = useState<LivePlan[] | null>(null);

  useEffect(() => {
    const apiBase =
      process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000/api/v1';
    let cancelled = false;
    void fetch(`${apiBase}/billing/plans`)
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as { plans?: LivePlan[] } | LivePlan[];
        return Array.isArray(payload) ? payload : payload.plans ?? null;
      })
      .then((data) => {
        if (!cancelled && Array.isArray(data) && data.length > 0) setLive(data);
      })
      .catch(() => {
        /* keep static fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cards = pricingPlans.map((plan) => {
    const synced = live?.find((p) => p.id === plan.id);
    return {
      ...plan,
      name: synced?.name ?? plan.name,
      description: synced?.description ?? plan.description,
      price: synced?.price ?? plan.price,
      priceCents: synced?.priceCents ?? (plan.price > 0 ? plan.price * 100 : 0),
      currency: synced?.currency ?? 'USD',
      period: synced?.period ?? plan.period,
      priceSource: synced?.priceSource ?? 'fallback',
    };
  });

  return (
    <div className="grid gap-6 lg:grid-cols-4">
      {cards.map((plan, i) => (
        <motion.div
          key={plan.id}
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.08 }}
          className={`relative flex flex-col rounded-2xl border p-6 ${
            plan.highlighted
              ? 'border-primary bg-primary/5 shadow-lg shadow-primary/10'
              : 'glass'
          }`}
        >
          {plan.highlighted ? (
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-0.5 text-xs font-medium text-primary-foreground">
              Most popular
            </span>
          ) : null}
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-lg font-semibold">{plan.name}</h3>
            {plan.priceSource === 'polar' ? (
              <span className="rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">Polar</span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
          <div className="mt-6 flex items-baseline gap-1">
            <span className="text-4xl font-bold">{formatPrice(plan)}</span>
            {plan.price > 0 ? <span className="text-muted-foreground">/{plan.period}</span> : null}
          </div>
          <ul className="mt-6 flex-1 space-y-3">
            {plan.features.map((feature) => (
              <li key={feature} className="flex gap-2 text-sm">
                <Check className="h-4 w-4 shrink-0 text-primary" />
                {feature}
              </li>
            ))}
          </ul>
          <div className="mt-8 pt-2">
            {plan.id === 'agency' ? (
              <Button
                href="/contact?plan=agency"
                variant={plan.highlighted ? 'primary' : 'secondary'}
                pill
                className="w-full"
              >
                {plan.cta}
              </Button>
            ) : (
              <Button
                href={appLoginUrl('/settings?tab=billing')}
                external
                variant={plan.highlighted ? 'primary' : 'secondary'}
                pill
                className="w-full"
              >
                {plan.cta}
              </Button>
            )}
          </div>
          {plan.id !== ('agency' as PlanId) ? (
            <p className="mt-3 text-center text-xs text-muted-foreground">Checkout powered by Polar</p>
          ) : null}
        </motion.div>
      ))}
    </div>
  );
}

export function PricingFaq() {
  return (
    <div className="glass mt-16 rounded-2xl p-8">
      <h3 className="text-lg font-semibold">Questions about pricing?</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        Paid plans checkout through Polar inside the app. Agency plans can still talk to sales first.
      </p>
      <div className="mt-6 max-w-md">
        <LeadForm type="waitlist" plan="pricing" />
      </div>
    </div>
  );
}

'use client';

import { Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { pricingPlans } from '@/content/pricing';
import { Button } from '@/components/ui/button';
import { appLoginUrl } from '@/lib/utils';
import { LeadForm } from '@/components/marketing/lead-form';

export function PricingCards() {
  return (
    <div className="grid gap-6 lg:grid-cols-4">
      {pricingPlans.map((plan, i) => (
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
          <h3 className="text-lg font-semibold">{plan.name}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
          <div className="mt-6 flex items-baseline gap-1">
            <span className="text-4xl font-bold">${plan.price}</span>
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
                href={appLoginUrl('/login')}
                external
                variant={plan.highlighted ? 'primary' : 'secondary'}
                pill
                className="w-full"
              >
                {plan.cta}
              </Button>
            )}
          </div>
          {plan.stripePriceId === null ? (
            <p className="mt-3 text-center text-xs text-muted-foreground">Stripe checkout coming soon</p>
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
        Payments are not live yet. Join the waitlist or contact us for early access pricing.
      </p>
      <div className="mt-6 max-w-md">
        <LeadForm type="waitlist" plan="pricing" />
      </div>
    </div>
  );
}

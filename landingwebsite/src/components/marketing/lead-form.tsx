'use client';

import { useState } from 'react';
import { Loader2, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/input';
import { Textarea } from '@/components/ui/input';
import { trackLeadEvent } from '@/lib/analytics-events';
import type { LeadType } from '@/lib/leads/types';

type LeadFormProps = {
  type: LeadType;
  compact?: boolean;
  plan?: string;
  submitLabel?: string;
  showMessage?: boolean;
  showCompany?: boolean;
};

export function LeadForm({
  type,
  compact = false,
  plan,
  submitLabel,
  showMessage = type === 'contact' || type === 'demo',
  showCompany = type === 'demo' || type === 'contact',
}: LeadFormProps) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');

  const labels: Record<LeadType, string> = {
    newsletter: 'Subscribe',
    contact: 'Send message',
    demo: 'Request demo',
    waitlist: 'Join waitlist',
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('loading');
    setError('');

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          email,
          name: name || undefined,
          company: company || undefined,
          message: message || undefined,
          plan: plan || undefined,
          source: typeof window !== 'undefined' ? window.location.pathname : undefined,
        }),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? 'Something went wrong');
      }

      setStatus('success');
      trackLeadEvent(type, { email });
      setEmail('');
      setName('');
      setCompany('');
      setMessage('');
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Failed to submit');
    }
  }

  if (status === 'success') {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
        <CheckCircle2 className="h-5 w-5 shrink-0" />
        <span>Thanks! We&apos;ll be in touch soon.</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!compact && showCompany ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${type}-name`}>Name</Label>
            <Input id={`${type}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" />
          </div>
          <div>
            <Label htmlFor={`${type}-company`}>Company</Label>
            <Input id={`${type}-company`} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Agency Inc." />
          </div>
        </div>
      ) : null}

      <div className={compact ? 'flex flex-col gap-2 sm:flex-row sm:items-stretch' : undefined}>
        {!compact ? <Label htmlFor={`${type}-email`}>Email</Label> : null}
        <Input
          id={`${type}-email`}
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className={compact ? 'min-h-11 flex-1' : 'mt-1.5'}
        />
        {compact ? (
          <Button type="submit" disabled={status === 'loading'} size="md" pill className="w-full shrink-0 sm:w-auto">
            {status === 'loading' ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : 'Subscribe'}
          </Button>
        ) : null}
      </div>

      {showMessage && !compact ? (
        <div>
          <Label htmlFor={`${type}-message`}>Message</Label>
          <Textarea
            id={`${type}-message`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tell us about your Meta ads workflow..."
            className="mt-1.5"
          />
        </div>
      ) : null}

      {!compact ? (
        <>
          {error ? <p className="text-sm text-red-500">{error}</p> : null}
          <Button type="submit" disabled={status === 'loading'} pill className="w-full sm:w-auto">
            {status === 'loading' ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                Sending...
              </>
            ) : (
              submitLabel ?? labels[type]
            )}
          </Button>
        </>
      ) : null}
    </form>
  );
}

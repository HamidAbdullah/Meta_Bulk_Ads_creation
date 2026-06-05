/** Client-safe analytics helpers (no next/script imports) */
export function trackLeadEvent(type: string, payload?: Record<string, string>) {
  if (typeof window === 'undefined') return;
  const w = window as Window & {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    posthog?: { capture: (e: string, p?: Record<string, unknown>) => void };
  };
  w.gtag?.('event', 'generate_lead', { lead_type: type, ...payload });
  w.fbq?.('track', 'Lead', { content_name: type });
  w.posthog?.capture('lead_submitted', { type, ...payload });
}

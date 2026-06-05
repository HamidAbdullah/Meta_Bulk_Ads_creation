import { z } from 'zod';

export const leadTypes = [
  'newsletter',
  'contact',
  'demo',
  'waitlist',
] as const;

export type LeadType = (typeof leadTypes)[number];

export const leadPayloadSchema = z.object({
  type: z.enum(leadTypes),
  email: z.string().email(),
  name: z.string().max(120).optional(),
  company: z.string().max(120).optional(),
  message: z.string().max(5000).optional(),
  plan: z.string().max(40).optional(),
  source: z.string().max(80).optional(),
  metadata: z.record(z.string()).optional(),
});

export type LeadPayload = z.infer<typeof leadPayloadSchema>;

export interface StoredLead extends LeadPayload {
  id: string;
  createdAt: string;
  ip?: string;
  userAgent?: string;
}

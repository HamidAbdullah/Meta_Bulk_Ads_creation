import 'server-only';

import { createSupabaseAdminClient } from '@/lib/supabase/admin';

type AuditLogInput = {
  userId: string;
  eventType: string;
  request?: Request;
  metadata?: Record<string, unknown>;
};

function getClientIp(request?: Request) {
  if (!request) return null;

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) return forwardedFor.split(',')[0]?.trim() ?? null;

  return request.headers.get('x-real-ip');
}

export async function writeAuthAuditLog({
  userId,
  eventType,
  request,
  metadata = {},
}: AuditLogInput) {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from('auth_audit_logs').insert({
      user_id: userId,
      event_type: eventType,
      ip_address: getClientIp(request),
      user_agent: request?.headers.get('user-agent') ?? null,
      metadata,
    });
  } catch {
    // Audit logging must not block the user-facing auth/token flow.
  }
}

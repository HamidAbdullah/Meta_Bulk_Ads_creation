import { NextRequest, NextResponse } from 'next/server';
import { leadPayloadSchema } from '@/lib/leads/types';
import { storeLead } from '@/lib/leads/store';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = leadPayloadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? 'Invalid payload' },
        { status: 400 },
      );
    }

    const record = await storeLead(parsed.data, {
      ip: req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? undefined,
      userAgent: req.headers.get('user-agent') ?? undefined,
    });

    return NextResponse.json({ success: true, id: record.id });
  } catch (err) {
    console.error('[leads]', err);
    return NextResponse.json({ error: 'Failed to store submission' }, { status: 500 });
  }
}

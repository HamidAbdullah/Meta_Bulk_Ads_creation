import { NextResponse } from 'next/server';
import { z } from 'zod';
import { writeAuthAuditLog } from '@/lib/auth/audit-log';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  FirebaseSessionError,
  getFirebaseIdTokenMaxAgeSeconds,
  verifyFirebaseIdToken,
} from '@/lib/firebase/server';
import { FIREBASE_ID_TOKEN_COOKIE } from '@/lib/firebase/session-cookie';

export const dynamic = 'force-dynamic';

const sessionSchema = z.object({
  idToken: z.string().min(1),
  fullName: z.string().trim().max(120).optional().nullable(),
});

function clearSessionResponse() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(FIREBASE_ID_TOKEN_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}

function isServerConfigError(error: unknown) {
  return error instanceof Error && error.message.startsWith('Missing ');
}

export async function POST(request: Request) {
  try {
    const body = sessionSchema.parse(await request.json());
    const firebaseUser = await verifyFirebaseIdToken(body.idToken);
    const maxAge = getFirebaseIdTokenMaxAgeSeconds(body.idToken);

    if (maxAge <= 0) {
      throw new FirebaseSessionError('Firebase ID token has expired');
    }

    const admin = createSupabaseAdminClient();
    const fullName = body.fullName || firebaseUser.displayName;

    const { error } = await admin.from('profiles').upsert(
      {
        id: firebaseUser.uid,
        email: firebaseUser.email ?? '',
        full_name: fullName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await writeAuthAuditLog({
      userId: firebaseUser.uid,
      eventType: 'firebase_session.started',
      request,
      metadata: { emailVerified: firebaseUser.emailVerified },
    });

    const response = NextResponse.json({
      success: true,
      user: firebaseUser,
    });

    response.cookies.set(FIREBASE_ID_TOKEN_COOKIE, body.idToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge,
    });

    return response;
  } catch (error) {
    if (error instanceof FirebaseSessionError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? 'Invalid session request' },
        { status: 400 },
      );
    }

    if (isServerConfigError(error)) {
      return NextResponse.json(
        { success: false, error: error instanceof Error ? error.message : 'Missing server configuration' },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: false, error: 'Unable to create Firebase session' }, { status: 500 });
  }
}

export async function DELETE() {
  return clearSessionResponse();
}

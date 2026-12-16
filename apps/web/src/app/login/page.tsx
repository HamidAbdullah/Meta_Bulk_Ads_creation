'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Facebook, Loader2, ShieldCheck } from 'lucide-react';
import { signInWithFacebookPopup, FacebookAuthError } from '@/lib/firebase/facebook-auth';
import { authenticateWithBackend } from '@/lib/auth/facebook-session';
import { clearLocalSession } from '@/lib/session-cleanup';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { useAuthStore } from '@/stores/auth-store';
import { AuthBrandShell } from '@/components/auth/auth-brand-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function FacebookLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const redirectTo = searchParams.get('redirectTo') || '/dashboard';
  const legalBase = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001';

  const continueWithFacebook = async () => {
    if (!isFirebaseConfigured()) {
      setError('Facebook login is not configured yet. Please contact the administrator.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      clearLocalSession();
      const facebook = await signInWithFacebookPopup(true, { clearExistingSession: true });
      const appSession = await authenticateWithBackend(facebook);
      useAuthStore.getState().setAuth({
        ...appSession,
        facebook: appSession.facebook,
      });
      router.refresh();
      router.push(redirectTo);
    } catch (authError) {
      setError(
        authError instanceof FacebookAuthError
          ? authError.message
          : 'Facebook sign-in could not be completed. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell>
      <Card className="w-full max-w-md border-border/70 shadow-sm">
        <CardHeader className="space-y-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1877F2] text-white">
            <Facebook className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-2xl">Welcome to MetaBulkAds</CardTitle>
            <CardDescription>Sign in securely with your Facebook account.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {error ? (
            <div role="alert" className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          <Button type="button" className="w-full gap-2 bg-[#1877F2] hover:bg-[#166fe0]" onClick={continueWithFacebook} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Facebook className="h-4 w-4" />}
            {loading ? 'Connecting to Facebook…' : 'Continue with Facebook'}
          </Button>

          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Business assets are connected separately after sign-in.</span>
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            By continuing, you agree to our{' '}
            <a href={`${legalBase}/privacy-policy`} className="text-[#1877F2] hover:underline">Privacy Policy</a>{' '}
            and{' '}
            <a href={`${legalBase}/terms-of-service`} className="text-[#1877F2] hover:underline">Terms of Service</a>.
          </p>
        </CardContent>
      </Card>
    </AuthBrandShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading…</div>}>
      <FacebookLoginForm />
    </Suspense>
  );
}

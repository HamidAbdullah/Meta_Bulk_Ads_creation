'use client';

import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { ArrowRight, Loader2, Lock, Mail } from 'lucide-react';
import { clearLocalSession } from '@/lib/session-cleanup';
import { createFirebaseEmailAppSession } from '@/lib/auth/firebase-email-session';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase/config';
import { normalizeAuthError } from '@/lib/firebase/auth-error.util';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { AuthBrandShell } from '@/components/auth/auth-brand-shell';

type FormState = {
  email: string;
  password: string;
};

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const firebaseAuth = useMemo(() => (isFirebaseConfigured() ? getFirebaseAuth() : null), []);
  const [form, setForm] = useState<FormState>({ email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const redirectTo = searchParams.get('redirectTo') || '/dashboard';

  const updateField = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = form.email.trim();

    if (!email) {
      setError('Email is required.');
      return;
    }

    if (!form.password) {
      setError('Password is required.');
      return;
    }

    if (!firebaseAuth) {
      setError('Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const credential = await signInWithEmailAndPassword(firebaseAuth, email, form.password);
      const idToken = await credential.user.getIdToken(true);
      clearLocalSession();
      await createFirebaseEmailAppSession(credential.user, {
        idToken,
        fullName: credential.user.displayName,
      });
      toast.success('Signed in');
      router.refresh();
      router.push(redirectTo);
    } catch (signInError) {
      const normalized = normalizeAuthError(signInError);
      setError(normalized.code === 'auth/invalid-credential' ? 'Invalid email or password.' : normalized.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell>
      <Card className="w-full max-w-md border-border/70 shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1877F2] text-white">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-2xl">Sign in</CardTitle>
            <CardDescription>Use your Meta Bulk Ads Studio account.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            {error ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={(event) => updateField('email', event.target.value)}
                  autoComplete="email"
                  placeholder="you@company.com"
                  className="pl-9"
                  disabled={loading}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="password">Password</Label>
                <Link
                  href="/auth/forgot-password"
                  className="text-xs font-medium text-[#1877F2] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="password"
                value={form.password}
                onChange={(event) => updateField('password', event.target.value)}
                autoComplete="current-password"
                placeholder="Enter your password"
                disabled={loading}
              />
            </div>

            <Button type="submit" className="w-full gap-2" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {loading ? 'Signing in' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Need an account?{' '}
            <Link href="/auth/sign-up" className="font-medium text-[#1877F2] hover:underline">
              Create one
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthBrandShell>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <SignInForm />
    </Suspense>
  );
}

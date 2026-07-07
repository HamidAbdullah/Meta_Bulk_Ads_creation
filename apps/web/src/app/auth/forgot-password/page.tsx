'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { appPath } from '@/lib/app-path';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase/config';
import { normalizeAuthError } from '@/lib/firebase/auth-error.util';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthBrandShell } from '@/components/auth/auth-brand-shell';

export default function ForgotPasswordPage() {
  const firebaseAuth = useMemo(() => (isFirebaseConfigured() ? getFirebaseAuth() : null), []);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();

    if (!trimmed) {
      setError('Email is required.');
      return;
    }

    if (!firebaseAuth) {
      setError('Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const continueUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${appPath('/auth/sign-in')}`
          : undefined;

      await sendPasswordResetEmail(
        firebaseAuth,
        trimmed,
        continueUrl ? { url: continueUrl, handleCodeInApp: false } : undefined,
      );
      setSent(true);
    } catch (resetError) {
      const normalized = normalizeAuthError(resetError);
      if (normalized.code === 'auth/invalid-email') {
        setError('Enter a valid email address.');
      } else if (normalized.code === 'auth/too-many-requests') {
        setError('Too many attempts. Wait a few minutes and try again.');
      } else {
        setError(normalized.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell>
      <Card className="w-full max-w-md border-border/70 shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1877F2] text-white">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-2xl">Reset password</CardTitle>
            <CardDescription>
              {sent
                ? 'Check your inbox and spam folder for a password reset link.'
                : 'Enter your email and we will send you a reset link.'}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="space-y-4">
              <div className="flex gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  If an account exists for <strong>{email.trim()}</strong>, you will receive an email
                  with instructions to reset your password. If you do not see it within a few minutes,
                  check your <strong>spam</strong> or <strong>junk</strong> folder.
                </span>
              </div>
              <Button asChild variant="outline" className="w-full gap-2">
                <Link href="/auth/sign-in">
                  <ArrowLeft className="h-4 w-4" />
                  Back to sign in
                </Link>
              </Button>
            </div>
          ) : (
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
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError(null);
                    }}
                    autoComplete="email"
                    placeholder="you@company.com"
                    className="pl-9"
                    disabled={loading}
                  />
                </div>
              </div>

              <Button type="submit" className="w-full gap-2" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                {loading ? 'Sending link' : 'Send reset link'}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                <Link href="/auth/sign-in" className="inline-flex items-center gap-1 font-medium text-[#1877F2] hover:underline">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </Link>
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthBrandShell>
  );
}

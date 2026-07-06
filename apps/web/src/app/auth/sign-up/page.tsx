'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { CheckCircle2, Loader2, Lock, Mail, User } from 'lucide-react';
import { clearLocalSession } from '@/lib/session-cleanup';
import { createFirebaseEmailAppSession } from '@/lib/auth/firebase-email-session';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase/config';
import { normalizeAuthError } from '@/lib/firebase/auth-error.util';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthBrandShell } from '@/components/auth/auth-brand-shell';

type FormState = {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
};

const initialForm: FormState = {
  fullName: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export default function SignUpPage() {
  const router = useRouter();
  const firebaseAuth = useMemo(() => (isFirebaseConfigured() ? getFirebaseAuth() : null), []);
  const [form, setForm] = useState<FormState>(initialForm);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const updateField = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
    setMessage(null);
  };

  const validate = () => {
    if (!form.fullName.trim()) return 'Full name is required.';
    if (!form.email.trim()) return 'Email is required.';
    if (form.password.length < 8) return 'Password must be at least 8 characters.';
    if (form.password !== form.confirmPassword) return 'Confirm password must match password.';
    return null;
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validate();

    if (validationError) {
      setError(validationError);
      return;
    }

    if (!firebaseAuth) {
      setError('Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const fullName = form.fullName.trim();
      const credential = await createUserWithEmailAndPassword(
        firebaseAuth,
        form.email.trim(),
        form.password,
      );
      await updateProfile(credential.user, { displayName: fullName });
      const idToken = await credential.user.getIdToken(true);
      clearLocalSession();
      await createFirebaseEmailAppSession(credential.user, { idToken, fullName });
      toast.success('Account created');
      router.refresh();
      router.push('/dashboard');
      return;
    } catch (signUpError) {
      const normalized = normalizeAuthError(signUpError);
      setError(
        normalized.code === 'auth/email-already-in-use'
          ? 'An account already exists for this email.'
          : normalized.message,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell>
      <Card className="w-full max-w-md border-border/70 shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1877F2] text-white">
            <User className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-2xl">Create account</CardTitle>
            <CardDescription>Start with email and password.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            {error ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            ) : null}
            {message ? (
              <div className="flex gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{message}</span>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="fullName">Full name</Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="fullName"
                  value={form.fullName}
                  onChange={(event) => updateField('fullName', event.target.value)}
                  autoComplete="name"
                  className="pl-9"
                  disabled={loading}
                />
              </div>
            </div>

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
                  className="pl-9"
                  disabled={loading}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={(event) => updateField('password', event.target.value)}
                  autoComplete="new-password"
                  className="pl-9"
                  disabled={loading}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="confirmPassword"
                  type="password"
                  value={form.confirmPassword}
                  onChange={(event) => updateField('confirmPassword', event.target.value)}
                  autoComplete="new-password"
                  className="pl-9"
                  disabled={loading}
                />
              </div>
            </div>

            <Button type="submit" className="w-full gap-2" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {loading ? 'Creating account' : 'Create account'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link href="/auth/sign-in" className="font-medium text-[#1877F2] hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthBrandShell>
  );
}

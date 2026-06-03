'use client';

import { useState, Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { signInWithFacebookPopup, FacebookAuthError } from '@/lib/firebase/facebook-auth';
import { fetchServerOAuthDebug } from '@/lib/firebase/oauth-debug';
import { authenticateWithBackend } from '@/lib/auth/facebook-session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

type FormData = z.infer<typeof schema>;

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [error, setError] = useState('');
  const [facebookLoading, setFacebookLoading] = useState(false);
  const [showHttpsHint, setShowHttpsHint] = useState(false);

  const urlError = searchParams.get('error');
  const displayError = error || (urlError ? decodeURIComponent(urlError) : '');

  useEffect(() => {
    setShowHttpsHint(
      window.location.protocol === 'http:' &&
        (process.env.NEXT_PUBLIC_FRONTEND_URL?.startsWith('https://') ?? false),
    );
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
    void fetchServerOAuthDebug(apiUrl).then((debug) => {
      console.info('[Facebook Auth] Server OAuth diagnostics', debug);
    });
  }, []);

  const { register, handleSubmit, formState: { isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: 'admin@bulkads.local', password: 'Admin123!@#' },
  });

  const onSubmit = async (data: FormData) => {
    setError('');
    try {
      const res = await api.post<{
        accessToken: string;
        refreshToken: string;
        user: { id: string; email: string; roleName: string; permissions: string[] };
      }>('/auth/login', data);
      setAuth(res);
      router.push('/dashboard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login failed');
    }
  };

  const continueWithFacebook = async () => {
    setError('');
    if (!isFirebaseConfigured()) {
      setError('Firebase is not configured. Add NEXT_PUBLIC_FIREBASE_* keys to .env');
      return;
    }
    setFacebookLoading(true);
    try {
      const fb = await signInWithFacebookPopup();
      const session = await authenticateWithBackend(fb);
      setAuth({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        user: session.user,
      });
      router.push('/dashboard');
    } catch (e) {
      const message =
        e instanceof FacebookAuthError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'Facebook sign-in failed';
      setError(message);
    } finally {
      setFacebookLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in to Bulk Ads</CardTitle>
          <p className="text-sm text-muted-foreground">
            Sign in with Facebook via Firebase to connect Meta ad accounts, pages, and Instagram.
          </p>
          {showHttpsHint && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
              Facebook requires HTTPS. Open{' '}
              <a
                href={`${process.env.NEXT_PUBLIC_FRONTEND_URL}/login`}
                className="underline font-medium"
              >
                {process.env.NEXT_PUBLIC_FRONTEND_URL}/login
              </a>
              , then on ngrok&apos;s page click <strong>Visit Site</strong> (free plan shows this once).
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            type="button"
            variant="default"
            className="w-full bg-[#1877F2] hover:bg-[#166fe5] text-white"
            onClick={() => void continueWithFacebook()}
            disabled={facebookLoading || !isFirebaseConfigured()}
          >
            {facebookLoading ? 'Connecting…' : 'Continue with Facebook'}
          </Button>
          {!isFirebaseConfigured() && (
            <p className="text-xs text-amber-600 text-center">
              Configure Firebase in .env (see .env.example)
            </p>
          )}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">or email</span>
            </div>
          </div>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" {...register('email')} />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" {...register('password')} />
            </div>
            {displayError && <p className="text-sm text-destructive">{displayError}</p>}
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}

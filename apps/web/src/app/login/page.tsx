'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  BarChart3,
  Facebook,
  Layers,
  Lock,
  Shield,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore, type AuthUser } from '@/stores/auth-store';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { signInWithFacebookPopup, FacebookAuthError } from '@/lib/firebase/facebook-auth';
import { authenticateWithBackend } from '@/lib/auth/facebook-session';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MetaSyncProgress } from '@/components/meta/meta-sync-progress';
import { buildSyncStepsFromResult } from '@/components/meta/meta-sync-progress';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

type FormData = z.infer<typeof schema>;

const features = [
  { icon: Upload, title: 'Bulk ad creation', desc: 'Upload hundreds of creatives in one job' },
  { icon: Layers, title: 'Multi-account', desc: 'Manage ad accounts for any Facebook user' },
  { icon: BarChart3, title: 'Campaign control', desc: 'Sync and launch Meta campaigns at scale' },
  { icon: Zap, title: 'Production ready', desc: 'Built for agencies and media buying teams' },
];

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const accessToken = useAuthStore((s) => s.accessToken);
  const setAuth = useAuthStore((s) => s.setAuth);
  const [hydrated, setHydrated] = useState(false);
  const [facebookLoading, setFacebookLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [completedSync, setCompletedSync] = useState<ReturnType<typeof buildSyncStepsFromResult>>();

  const urlError = searchParams.get('error');

  const [facebookUrlHint, setFacebookUrlHint] = useState<string | null>(null);

  useEffect(() => {
    const { protocol, hostname } = window.location;
    const secureAppUrl = process.env.NEXT_PUBLIC_FRONTEND_URL;
    const secureHost = secureAppUrl?.replace(/^https?:\/\//, '').replace(/\/$/, '');

    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      setFacebookUrlHint(
        secureHost
          ? `Facebook login requires HTTPS. Open https://${secureHost}/login instead of localhost.`
          : 'Facebook login requires HTTPS. Use your ngrok URL, not localhost.',
      );
    } else if (protocol !== 'https:') {
      setFacebookUrlHint(
        secureAppUrl?.startsWith('https://')
          ? `Facebook login requires HTTPS. Open ${secureAppUrl}/login (not this HTTP page), then try again.`
          : 'Facebook login requires HTTPS. Open your ngrok URL and click Visit Site.',
      );
    }
  }, []);

  useEffect(() => {
    const finish = () => setHydrated(true);
    if (useAuthStore.persist.hasHydrated()) finish();
    else return useAuthStore.persist.onFinishHydration(finish);
  }, []);

  useEffect(() => {
    if (hydrated && accessToken) {
      router.replace('/dashboard');
    }
  }, [hydrated, accessToken, router]);

  const { register, handleSubmit, formState: { isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data: FormData) => {
    try {
      const res = await api.post<{
        accessToken: string;
        refreshToken: string;
        user: AuthUser;
      }>('/auth/login', data);
      setAuth(res);
      try {
        const fbAccounts = await api.get<
          Array<{
            id: string;
            name: string | null;
            email: string | null;
            pictureUrl: string | null;
            isPrimary: boolean;
          }>
        >('/meta/facebook-accounts', res.accessToken);
        const primary = fbAccounts.find((a) => a.isPrimary) ?? fbAccounts[0];
        if (primary) {
          useAuthStore.getState().setFacebook({
            id: primary.id,
            name: primary.name,
            email: primary.email,
            pictureUrl: primary.pictureUrl,
          });
        }
      } catch {
        /* no Facebook connection */
      }
      toast.success('Welcome back');
      router.push('/dashboard');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Login failed');
    }
  };

  const continueWithFacebook = async () => {
    if (!isFirebaseConfigured()) {
      toast.error('Facebook login is not configured');
      return;
    }
    setFacebookLoading(true);
    setSyncing(true);
    setCompletedSync(undefined);
    try {
      const fb = await signInWithFacebookPopup();
      const session = await authenticateWithBackend(fb);
      setAuth({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        user: session.user,
        facebook: session.facebook
          ? {
              id: session.facebook.id,
              name: session.facebook.name,
              email: session.facebook.email,
              pictureUrl: session.facebook.pictureUrl,
            }
          : null,
      });
      if (session.assetSync) {
        setCompletedSync(
          buildSyncStepsFromResult({
            ...session.assetSync,
            businessCount: session.assetSync.businessCount ?? 0,
          }),
        );
      }
      toast.success('Signed in with Facebook');
      // Go to dashboard if connected with at least one ad account, otherwise prompt to select
      if (session.needsAccountSelection) {
        router.push('/meta-assets?welcome=1');
      } else {
        router.push('/dashboard');
      }
    } catch (e) {
      const message =
        e instanceof FacebookAuthError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'Facebook sign-in failed';
      toast.error(message);
    } finally {
      setFacebookLoading(false);
      setSyncing(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden bg-gradient-to-br from-[#1877F2] via-[#0d5bb8] to-[#0a3d7a] text-white">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImEiIHdpZHRoPSI2MCIgaGVpZ2h0PSI2MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHBhdGggZD0iTTAgNjBoNjBWMHoiIGZpbGw9Im5vbmUiLz48cGF0aCBkPSJNMzAgMzBoMzBWMHoiIGZpbGw9IndoaXRlIiBmaWxsLW9wYWNpdHk9Ii4wMyIvPjwvcGF0dGVybj48L2RlZnM+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0idXJsKCNhKSIvPjwvc3ZnPg==')] opacity-40" />
        <div className="relative">
          <div className="flex items-center gap-3 mb-10">
            <div className="h-11 w-11 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center font-bold text-lg">
              M
            </div>
            <div>
              <p className="font-semibold text-lg">Meta Ad Studio</p>
              <p className="text-white/70 text-sm">Bulk Meta Ads Creation</p>
            </div>
          </div>
          <h1 className="text-4xl font-bold tracking-tight leading-tight max-w-md">
            Create Meta ads at scale, beautifully.
          </h1>
          <p className="mt-4 text-white/80 max-w-md text-lg">
            Connect Facebook, sync your ad accounts, and launch bulk campaigns — built for agencies
            and performance teams.
          </p>
        </div>
        <ul className="relative grid grid-cols-2 gap-4 max-w-lg">
          {features.map((f) => (
            <li
              key={f.title}
              className="rounded-xl bg-white/10 backdrop-blur border border-white/10 p-4"
            >
              <f.icon className="h-5 w-5 mb-2 text-white/90" />
              <p className="font-medium text-sm">{f.title}</p>
              <p className="text-xs text-white/70 mt-1">{f.desc}</p>
            </li>
          ))}
        </ul>
        <p className="relative text-xs text-white/50 flex items-center gap-2">
          <Shield className="h-3.5 w-3.5" />
          Enterprise-grade security · OAuth 2.0 · Encrypted tokens
        </p>
      </div>

      {/* Auth panel */}
      <div className="flex items-center justify-center p-6 sm:p-12 bg-background">
        <div className="w-full max-w-md space-y-8">
          <div className="lg:hidden flex items-center gap-2 mb-2">
            <div className="h-9 w-9 rounded-lg bg-[#1877F2] flex items-center justify-center text-white font-bold">
              M
            </div>
            <span className="font-semibold">Meta Ad Studio</span>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight">Sign in</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Connect with Facebook to sync ad accounts, or use email.
            </p>
          </div>

          {urlError && (
            <p className="text-sm text-destructive rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
              {decodeURIComponent(urlError)}
            </p>
          )}

          {facebookUrlHint && (
            <p className="text-sm text-amber-800 dark:text-amber-200 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2">
              {facebookUrlHint}
            </p>
          )}

          {(syncing || completedSync) && (
            <MetaSyncProgress active={syncing} completedSteps={completedSync} />
          )}

          <Button
            type="button"
            size="lg"
            className="w-full h-12 text-base bg-[#1877F2] hover:bg-[#166fe0] shadow-lg shadow-[#1877F2]/20"
            onClick={continueWithFacebook}
            disabled={facebookLoading}
          >
            <Facebook className="h-5 w-5 mr-2 fill-current" />
            {facebookLoading ? 'Connecting…' : 'Continue with Facebook'}
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border/60" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-3 text-muted-foreground">Or email</span>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" {...register('email')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                {...register('password')}
              />
            </div>
            <Button type="submit" variant="outline" className="w-full h-11" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in with email'}
            </Button>
          </form>

          <p className="text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
            <Lock className="h-3 w-3" />
            Secured connection
            <Sparkles className="h-3 w-3 ml-1 opacity-50" />
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading…</div>}>
      <LoginFormInner />
    </Suspense>
  );
}

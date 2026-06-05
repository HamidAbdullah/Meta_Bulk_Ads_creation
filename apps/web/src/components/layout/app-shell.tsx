'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Megaphone,
  Upload,
  ImageIcon,
  Layers,
  Settings,
  Users,
  Moon,
  Sun,
  Zap,
  Plus,
  Activity,
} from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { clearLocalSession } from '@/lib/session-cleanup';
import { signOutFirebase } from '@/lib/firebase/facebook-auth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { useTheme } from '@/components/theme-provider';
import { MetaAccountSwitcher } from '@/components/meta/meta-account-switcher';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getDisplayEmail } from '@/lib/display-identity';
import { useMetaStore } from '@/stores/meta-store';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { api } from '@/lib/api';

const nav = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { href: '/jobs', label: 'Upload jobs', icon: Upload },
  { href: '/creatives', label: 'Creatives', icon: ImageIcon },
  { href: '/meta-assets', label: 'Meta assets', icon: Layers },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuthStore((s) => s.accessToken);
  const { user, refreshToken, facebook } = useAuthStore();
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const { theme, toggle } = useTheme();
  const isAdmin = user?.roleName === 'ADMIN';

  const prefetchRoute = (href: string) => {
    if (!token) return;
    if (href === '/dashboard') {
      void qc.prefetchQuery({
        queryKey: queryKeys.dashboard(filterAccountId),
        queryFn: () => api.get(withMetaAccountParam('/metrics/dashboard', filterAccountId), token),
        staleTime: 30_000,
      });
    }
    if (href === '/campaigns') {
      void qc.prefetchQuery({
        queryKey: queryKeys.campaigns(filterAccountId),
        queryFn: () => api.get(withMetaAccountParam('/campaigns', filterAccountId), token),
        staleTime: 30_000,
      });
    }
    if (href === '/jobs') {
      void qc.prefetchQuery({
        queryKey: queryKeys.jobs(filterAccountId, 1),
        queryFn: () => api.get(withMetaAccountParam('/jobs', filterAccountId, { limit: 20 }), token),
        staleTime: 30_000,
      });
    }
    if (href === '/creatives') {
      void qc.prefetchQuery({
        queryKey: queryKeys.creatives(filterAccountId, 1),
        queryFn: () => api.get(withMetaAccountParam('/creatives', filterAccountId, { limit: 50 }), token),
        staleTime: 30_000,
      });
    }
  };

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="w-64 h-screen sticky top-0 flex flex-col shrink-0 border-r border-border/60 bg-card/40 backdrop-blur-xl">
        <div className="shrink-0 px-5 py-5 border-b border-border/60">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#1877F2] to-[#0d5bb8] flex items-center justify-center text-white font-bold text-sm shadow-lg shadow-[#1877F2]/20">
              M
            </div>
            <div>
              <p className="font-semibold text-sm leading-tight">Meta Ad Studio</p>
              <p className="text-[10px] text-muted-foreground">Bulk ads platform</p>
            </div>
          </Link>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => prefetchRoute(item.href)}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
                  active
                    ? 'bg-[#1877F2]/10 text-[#1877F2] dark:text-[#4d9fff]'
                    : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}

          <div className="pt-4 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Quick actions
          </div>
          <Link
            href="/upload-job"
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
          >
            <Zap className="h-4 w-4" />
            New bulk upload
          </Link>
          <Link
            href="/campaigns/new"
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Create campaign
          </Link>
          {isAdmin && (
            <>
              <Link
                href="/users"
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
              >
                <Users className="h-4 w-4" />
                Users
              </Link>
              <Link
                href="/logs"
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
              >
                <Activity className="h-4 w-4" />
                Audit logs
              </Link>
            </>
          )}
        </nav>

        <div className="shrink-0 border-t border-border/60 p-4 space-y-2 bg-card/60 backdrop-blur">
          {facebook?.pictureUrl ? (
            <div className="flex items-center gap-2.5 px-1 py-1">
              <img src={facebook.pictureUrl} alt="" className="h-9 w-9 rounded-full ring-2 ring-[#1877F2]/15" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{facebook.name ?? 'Facebook'}</p>
                <p className="text-[10px] text-muted-foreground truncate">
                  {getDisplayEmail(user, facebook)}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground truncate px-1 py-1">
              {getDisplayEmail(user, facebook)}
            </p>
          )}
          <Link
            href="/settings"
            className={cn(
              'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors',
              pathname.startsWith('/settings')
                ? 'bg-muted text-foreground font-medium'
                : 'text-muted-foreground hover:bg-muted/80',
            )}
          >
            <Settings className="h-4 w-4" />
            Settings
          </Link>
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2 h-9" onClick={toggle}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-full h-9"
            onClick={async () => {
              try {
                if (refreshToken) await api.post('/auth/logout', { refreshToken });
              } catch {
                /* ignore */
              }
              if (isFirebaseConfigured()) {
                try {
                  await signOutFirebase();
                } catch {
                  /* ignore */
                }
              }
              clearLocalSession();
              router.push('/login');
            }}
          >
            Sign out
          </Button>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0 min-h-screen">
        <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur-xl px-6 md:px-8 py-3 flex items-center justify-between gap-4">
          <p className="text-sm font-medium text-muted-foreground hidden sm:block truncate">
            {nav.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`))?.label ??
              'Meta Ad Studio'}
          </p>
          <MetaAccountSwitcher />
        </header>
        <div className="flex-1 max-w-7xl mx-auto w-full p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}

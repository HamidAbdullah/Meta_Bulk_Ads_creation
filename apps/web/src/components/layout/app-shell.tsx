'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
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
  Menu,
  X,
  Sparkles,
  Palette,
  Target,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { clearLocalSession } from '@/lib/session-cleanup';
import { signOutFirebase } from '@/lib/firebase/facebook-auth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { useTheme } from '@/components/theme-provider';
import { MetaAccountSwitcher } from '@/components/meta/meta-account-switcher';
import { CreditsWidget } from '@/components/credits/credits-widget';
import { CompactCreditsBadge } from '@/components/credits/compact-credits-badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getDisplayEmail } from '@/lib/display-identity';
import { useMetaStore } from '@/stores/meta-store';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import { api } from '@/lib/api';
import { appPath } from '@/lib/app-path';
import type { DatePreset } from '@/lib/intelligence-types';

export type AppShellUser = {
  id: string;
  email: string | null;
  fullName: string | null;
  role: string;
  status: string;
};

type NavItem = { href: string; label: string; icon: LucideIcon };

/** PDD §4 information architecture */
const primaryNav: NavItem[] = [
  { href: '/home', label: 'Home', icon: LayoutDashboard },
  { href: '/recommendations', label: 'Recommendations', icon: Sparkles },
  { href: '/creatives-intel', label: 'Creatives', icon: Palette },
  { href: '/audiences', label: 'Audiences', icon: Target },
  { href: '/launch', label: 'Launch', icon: Zap },
  { href: '/pulse', label: 'Pulse', icon: Activity },
];

const workflowNav: NavItem[] = [
  { href: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { href: '/jobs', label: 'Upload jobs', icon: Upload },
  { href: '/creatives', label: 'Creative library', icon: ImageIcon },
  { href: '/meta-assets', label: 'Meta assets', icon: Layers },
];

function NavLinks({
  items,
  pathname,
  onNavigate,
  prefetchRoute,
}: {
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
  prefetchRoute: (href: string) => void;
}) {
  return (
    <>
      {items.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            onMouseEnter={() => prefetchRoute(item.href)}
            className={cn(
              'flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150',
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
    </>
  );
}

function SidebarFooter({
  pathname,
  user,
  facebook,
  supabaseUser,
  theme,
  toggle,
  onSignOut,
}: {
  pathname: string;
  user: ReturnType<typeof useAuthStore.getState>['user'];
  facebook: ReturnType<typeof useAuthStore.getState>['facebook'];
  supabaseUser: AppShellUser;
  theme: string;
  toggle: () => void;
  onSignOut: () => void;
}) {
  const displayEmail = supabaseUser.email ?? getDisplayEmail(user, facebook) ?? 'Signed in';

  return (
    <div className="shrink-0 border-t border-border/60 p-4 space-y-2 bg-card/60 backdrop-blur">
      {facebook?.pictureUrl ? (
        <div className="flex items-center gap-2.5 px-1 py-1">
          {/* Remote user avatar URL is not known at build time for next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={facebook.pictureUrl} alt="" className="h-9 w-9 rounded-full ring-2 ring-[#1877F2]/15" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate">{facebook.name ?? 'Facebook'}</p>
            <p className="text-[10px] text-muted-foreground truncate">
              {displayEmail}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground truncate px-1 py-1">
          {supabaseUser.fullName ? `${supabaseUser.fullName} · ${displayEmail}` : displayEmail}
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
      <Button variant="outline" size="sm" className="w-full h-9" onClick={onSignOut}>
        Sign out
      </Button>
    </div>
  );
}

export function AppShell({
  children,
  supabaseUser,
}: {
  children: React.ReactNode;
  supabaseUser: AppShellUser;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuthStore((s) => s.accessToken);
  const { user, facebook } = useAuthStore();
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const { theme, toggle } = useTheme();
  const isAdmin = user?.roleName === 'ADMIN';
  const [mobileOpen, setMobileOpen] = useState(false);

  const defaultPreset: DatePreset = 'last_7d';

  const prefetchRoute = useCallback(
    (href: string) => {
      if (!token) return;
      const stale = 120_000;
      if (href === '/home' || href === '/dashboard') {
        void qc.prefetchQuery({
          queryKey: ['adpilot-home', filterAccountId, defaultPreset],
          queryFn: () =>
            api.get(
              withMetaAccountParam('/adpilot/home', filterAccountId, {
                datePreset: defaultPreset,
              }),
              token,
            ),
          staleTime: stale,
        });
      }
      if (href === '/recommendations') {
        void qc.prefetchQuery({
          queryKey: ['adpilot-recommendations', 'pending', 'all', filterAccountId],
          queryFn: () =>
            api.get(
              withMetaAccountParam('/adpilot/recommendations', filterAccountId, {
                status: 'pending',
              }),
              token,
            ),
          staleTime: stale,
        });
      }
      if (href === '/intelligence') {
        void qc.prefetchQuery({
          queryKey: queryKeys.growthHub(filterAccountId, defaultPreset),
          queryFn: () =>
            api.get(
              withMetaAccountParam('/intelligence/growth', filterAccountId, {
                datePreset: defaultPreset,
              }),
              token,
            ),
          staleTime: stale,
        });
      }
      if (href === '/audience-intelligence') {
        void qc.prefetchQuery({
          queryKey: queryKeys.audienceIntel(filterAccountId, defaultPreset),
          queryFn: () =>
            api.get(
              withMetaAccountParam('/intelligence/audience', filterAccountId, {
                datePreset: defaultPreset,
              }),
              token,
            ),
          staleTime: stale,
        });
      }
      if (href === '/creative-intelligence') {
        void qc.prefetchQuery({
          queryKey: queryKeys.creativeIntel(filterAccountId, defaultPreset),
          queryFn: () =>
            api.get(
              withMetaAccountParam('/intelligence/creatives', filterAccountId, {
                datePreset: defaultPreset,
              }),
              token,
            ),
          staleTime: stale,
        });
      }
      if (href === '/campaigns') {
        void qc.prefetchQuery({
          queryKey: queryKeys.campaigns(filterAccountId),
          queryFn: () => api.get(withMetaAccountParam('/campaigns', filterAccountId), token),
          staleTime: stale,
        });
      }
      if (href === '/jobs') {
        void qc.prefetchQuery({
          queryKey: queryKeys.jobs(filterAccountId, 1),
          queryFn: () => api.get(withMetaAccountParam('/jobs', filterAccountId, { limit: 20 }), token),
          staleTime: stale,
        });
      }
      if (href === '/creatives') {
        void qc.prefetchQuery({
          queryKey: queryKeys.creatives(filterAccountId, 1),
          queryFn: () =>
            api.get(withMetaAccountParam('/creatives', filterAccountId, { limit: 50 }), token),
          staleTime: stale,
        });
      }
    },
    [token, qc, filterAccountId],
  );

  const handleSignOut = async () => {
    if (isFirebaseConfigured()) {
      try {
        await signOutFirebase();
      } catch {
        /* ignore */
      }
    }
    try {
      await fetch(appPath('/api/auth/firebase/session'), { method: 'DELETE' });
    } catch {
      /* ignore */
    }
    clearLocalSession();
    router.refresh();
    router.push('/auth/sign-in');
  };

  const pageLabel =
    [...primaryNav, ...workflowNav].find(
      (n) => pathname === n.href || pathname.startsWith(`${n.href}/`),
    )?.label ?? 'AdPilot';

  const sidebarContent = (
    <>
      <div className="shrink-0 px-5 py-5 border-b border-border/60">
        <Link href="/home" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#1877F2] to-[#0d5bb8] flex items-center justify-center text-white font-bold text-sm shadow-lg shadow-[#1877F2]/20">
            A
          </div>
          <div>
            <p className="font-semibold text-sm leading-tight">AdPilot</p>
            <p className="text-[10px] text-muted-foreground">Meta ads command center</p>
          </div>
        </Link>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
        <div className="pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="h-3 w-3" />
          Command center
        </div>
        <NavLinks
          items={primaryNav}
          pathname={pathname}
          onNavigate={() => setMobileOpen(false)}
          prefetchRoute={prefetchRoute}
        />

        <div className="pt-4 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Workflow
        </div>
        <NavLinks
          items={workflowNav}
          pathname={pathname}
          onNavigate={() => setMobileOpen(false)}
          prefetchRoute={prefetchRoute}
        />

        <div className="pt-4 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Quick actions
        </div>
        <Link
          href="/launch"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
        >
          <Plus className="h-4 w-4" />
          New launch
        </Link>
        {isAdmin && (
          <>
            <Link
              href="/users"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
            >
              <Users className="h-4 w-4" />
              Users
            </Link>
            <Link
              href="/logs"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
            >
              <Activity className="h-4 w-4" />
              Audit logs
            </Link>
          </>
        )}
      </nav>

      <SidebarFooter
        pathname={pathname}
        user={user}
        facebook={facebook}
        supabaseUser={supabaseUser}
        theme={theme}
        toggle={toggle}
        onSignOut={handleSignOut}
      />
    </>
  );

  return (
    <div className="min-h-screen flex bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 h-screen sticky top-0 flex-col shrink-0 border-r border-border/60 bg-card/40 backdrop-blur-xl">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 bottom-0 w-[min(100vw-3rem,18rem)] flex flex-col bg-card border-r border-border/60 shadow-xl animate-in slide-in-from-left duration-200">
            <Button
              variant="ghost"
              size="sm"
              className="absolute top-3 right-3 h-8 w-8 p-0"
              onClick={() => setMobileOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <main className="flex-1 flex flex-col min-w-0 min-h-screen">
        <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur-xl px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="ghost"
              size="sm"
              className="lg:hidden shrink-0 h-9 w-9 p-0"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <p className="text-sm font-medium truncate">{pageLabel}</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <CompactCreditsBadge className="md:hidden shrink-0" />
            <div className="hidden md:block">
              <CreditsWidget />
            </div>
            <MetaAccountSwitcher />
          </div>
        </header>
        <div className="flex-1 max-w-[1600px] mx-auto w-full p-4 sm:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}

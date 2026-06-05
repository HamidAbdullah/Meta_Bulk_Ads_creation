'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Megaphone,
  Upload,
  ImageIcon,
  Settings,
  Layers,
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
import { api } from '@/lib/api';
import { useTheme } from '@/components/theme-provider';
import { MetaAccountSwitcher } from '@/components/meta/meta-account-switcher';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getDisplayEmail } from '@/lib/display-identity';

const nav = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { href: '/jobs', label: 'Upload jobs', icon: Upload },
  { href: '/creatives', label: 'Creatives', icon: ImageIcon },
  { href: '/meta-assets', label: 'Meta assets', icon: Layers },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, refreshToken, facebook } = useAuthStore();
  const { theme, toggle } = useTheme();
  const isAdmin = user?.roleName === 'ADMIN';

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="w-64 border-r border-border/60 bg-card/40 backdrop-blur-xl flex flex-col shrink-0">
        <div className="px-5 py-5 border-b border-border/60">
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

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                  active
                    ? 'bg-[#1877F2]/10 text-[#1877F2] dark:text-[#4d9fff] shadow-sm'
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
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
          >
            <Zap className="h-4 w-4" />
            New bulk upload
          </Link>
          <Link
            href="/campaigns/new"
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Create campaign
          </Link>
          {isAdmin && (
            <>
              <Link
                href="/users"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
              >
                <Users className="h-4 w-4" />
                Users
              </Link>
              <Link
                href="/logs"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted/80 transition-colors"
              >
                <Activity className="h-4 w-4" />
                Audit logs
              </Link>
            </>
          )}
        </nav>

        <div className="border-t border-border/60 p-4 space-y-3">
          {facebook?.pictureUrl ? (
            <div className="flex items-center gap-2 px-1">
              <img src={facebook.pictureUrl} alt="" className="h-8 w-8 rounded-full" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{facebook.name ?? 'Facebook'}</p>
                <p className="text-[10px] text-muted-foreground truncate">
                  {getDisplayEmail(user, facebook)}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground truncate px-1">
              {getDisplayEmail(user, facebook)}
            </p>
          )}
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2" onClick={toggle}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-full"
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

      <main className="flex-1 overflow-auto flex flex-col min-w-0">
        <header className="sticky top-0 z-10 border-b border-border/60 bg-background/70 backdrop-blur-xl px-6 md:px-8 py-3 flex items-center justify-between gap-4">
          <div className="text-sm text-muted-foreground hidden sm:block">
            {pathname === '/dashboard' ? 'Overview' : null}
          </div>
          <MetaAccountSwitcher />
        </header>
        <div className="flex-1 max-w-7xl mx-auto w-full p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}

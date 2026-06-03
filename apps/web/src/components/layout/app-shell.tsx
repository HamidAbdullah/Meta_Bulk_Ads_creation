'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Megaphone,
  Upload,
  ImageIcon,
  Settings,
  ScrollText,
  Plug,
  Users,
  Moon,
  Sun,
  Zap,
} from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { signOutFirebase } from '@/lib/firebase/facebook-auth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { api } from '@/lib/api';
import { useTheme } from '@/components/theme-provider';
import { MetaAccountSwitcher } from '@/components/meta/meta-account-switcher';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const nav = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { href: '/jobs', label: 'Bulk Upload Jobs', icon: Upload },
  { href: '/creatives', label: 'Creatives', icon: ImageIcon },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/logs', label: 'Logs', icon: ScrollText },
];

const secondaryNav = [
  { href: '/upload-job', label: 'New bulk upload', icon: Zap },
  { href: '/connect-meta', label: 'Meta connection', icon: Plug },
  { href: '/users', label: 'Users', icon: Users, admin: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, refreshToken } = useAuthStore();
  const { theme, toggle } = useTheme();
  const isAdmin = user?.roleName === 'ADMIN';

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="w-64 border-r border-border/60 bg-card/50 backdrop-blur flex flex-col shrink-0">
        <div className="px-5 py-5 border-b border-border/60">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-[#1877F2] flex items-center justify-center text-white font-bold text-sm">
              M
            </div>
            <div>
              <p className="font-semibold text-sm leading-tight">Bulk Ads</p>
              <p className="text-[10px] text-muted-foreground">Meta Ad Studio</p>
            </div>
          </div>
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
                  'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'bg-[#1877F2]/10 text-[#1877F2] dark:text-[#4d9fff]'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
          <div className="pt-4 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Actions
          </div>
          {secondaryNav
            .filter((n) => !n.admin || isAdmin)
            .map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors',
                    active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
        </nav>
        <div className="border-t border-border/60 p-4 space-y-2">
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2" onClick={toggle}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
          <p className="text-xs text-muted-foreground truncate px-1">{user?.email}</p>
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
              logout();
              router.push('/login');
            }}
          >
            Sign out
          </Button>
        </div>
      </aside>
      <main className="flex-1 overflow-auto flex flex-col">
        <header className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur px-6 md:px-8 py-3 flex items-center justify-end gap-4">
          <MetaAccountSwitcher />
        </header>
        <div className="flex-1 max-w-7xl mx-auto w-full p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}

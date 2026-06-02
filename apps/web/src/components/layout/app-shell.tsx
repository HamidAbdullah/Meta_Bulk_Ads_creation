'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const nav = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/upload-job', label: 'New Upload' },
  { href: '/jobs', label: 'Jobs' },
  { href: '/connect-meta', label: 'Meta' },
  { href: '/settings', label: 'Settings' },
  { href: '/users', label: 'Users', admin: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const isAdmin = user?.roleName === 'ADMIN';

  return (
    <div className="min-h-screen flex">
      <aside className="w-64 border-r bg-card p-4 flex flex-col">
        <div className="font-bold text-lg mb-8 px-2">Bulk Ads</div>
        <nav className="flex-1 space-y-1">
          {nav
            .filter((n) => !n.admin || isAdmin)
            .map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'block px-3 py-2 rounded-md text-sm',
                  pathname.startsWith(item.href) ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                )}
              >
                {item.label}
              </Link>
            ))}
        </nav>
        <div className="border-t pt-4 text-sm text-muted-foreground px-2">
          <p className="truncate">{user?.email}</p>
          <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => { logout(); router.push('/login'); }}>
            Sign out
          </Button>
        </div>
      </aside>
      <main className="flex-1 p-8 overflow-auto">{children}</main>
    </div>
  );
}

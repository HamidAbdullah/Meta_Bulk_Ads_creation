import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Megaphone, Upload, UserRound, Workflow } from 'lucide-react';
import { getFirebaseUserFromCookies, type VerifiedFirebaseUser } from '@/lib/firebase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardOverview } from '@/components/dashboard/dashboard-overview';

const quickLinks = [
  { href: '/upload-job', label: 'Upload Job', icon: Upload },
  { href: '/jobs', label: 'Jobs', icon: Workflow },
  { href: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { href: '/settings', label: 'Settings', icon: UserRound },
];

type DashboardProfileRow = {
  email: string;
  full_name: string | null;
  role: string | null;
  status: string | null;
  created_at: string | null;
};

function formatStatus(status: string) {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export default async function DashboardPage() {
  let user: VerifiedFirebaseUser;

  try {
    user = await getFirebaseUserFromCookies();
  } catch {
    redirect('/auth/sign-in');
  }

  const admin = createSupabaseAdminClient();
  const { data: profileData } = await admin
    .from('profiles')
    .select('email, full_name, role, status, created_at')
    .eq('id', user.uid)
    .maybeSingle();

  const profile = profileData as DashboardProfileRow | null;
  const profileStatus = profile?.status ?? 'active';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Signed in as {profile?.email ?? user.email ?? 'your account'}
          </p>
        </div>
        <Button asChild className="gap-2 bg-[#1877F2] hover:bg-[#166fe0]">
          <Link href="/upload-job">
            <Upload className="h-4 w-4" />
            Bulk upload
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="h-4 w-4 text-[#1877F2]" />
              Profile
            </CardTitle>
            <CardDescription>{profile?.full_name ?? 'Account profile'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Status</span>
              <Badge variant={profileStatus === 'active' ? 'success' : 'warning'}>
                {formatStatus(profileStatus)}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Role</span>
              <span className="font-medium">{profile?.role ?? 'user'}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Upload className="h-4 w-4 text-[#1877F2]" />
              Workflow
            </CardTitle>
            <CardDescription>Continue campaign upload work.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Button asChild variant="outline" size="sm" className="w-full justify-between">
              <Link href="/upload-job">
                Open upload job
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="w-full justify-between">
              <Link href="/jobs">
                View jobs
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Performance</h2>
        <DashboardOverview />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Quick links</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quickLinks.map((link) => {
            const Icon = link.icon;
            return (
              <Button key={link.href} asChild variant="outline" className="h-auto justify-between py-4">
                <Link href={link.href}>
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-[#1877F2]" />
                    {link.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </Link>
              </Button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

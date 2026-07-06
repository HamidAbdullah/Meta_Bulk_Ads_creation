import { redirect } from 'next/navigation';
import { UserRound } from 'lucide-react';
import { getFirebaseUserFromCookies, type VerifiedFirebaseUser } from '@/lib/firebase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type SettingsProfileRow = {
  email: string;
  full_name: string | null;
  role: string | null;
  status: string | null;
};

export default async function SettingsPage() {
  let user: VerifiedFirebaseUser;

  try {
    user = await getFirebaseUserFromCookies();
  } catch {
    redirect('/auth/sign-in');
  }

  const admin = createSupabaseAdminClient();
  const { data: profileData } = await admin
    .from('profiles')
    .select('email, full_name, role, status')
    .eq('id', user.uid)
    .maybeSingle();
  const profile = profileData as SettingsProfileRow | null;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your signed-in account profile.</p>
      </div>

      <Card className="border-border/70 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="h-4 w-4 text-[#1877F2]" />
            Profile
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3">
            <span className="text-muted-foreground">Email</span>
            <span className="font-medium">{profile?.email ?? user.email}</span>
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3">
            <span className="text-muted-foreground">Full name</span>
            <span className="font-medium">{profile?.full_name ?? 'Not set'}</span>
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3">
            <span className="text-muted-foreground">Role</span>
            <span className="font-medium">{profile?.role ?? 'user'}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Status</span>
            <Badge variant={profile?.status === 'active' || !profile?.status ? 'success' : 'warning'}>
              {profile?.status ?? 'active'}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

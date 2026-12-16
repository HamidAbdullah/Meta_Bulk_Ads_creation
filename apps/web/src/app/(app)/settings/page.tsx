import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getFirebaseUserFromCookies, type VerifiedFirebaseUser } from '@/lib/firebase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { SettingsAdpilotPanels } from '@/components/adpilot/settings-adpilot-panels';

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
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading settings…</p>}>
      <SettingsAdpilotPanels
        profile={{
          email: profile?.email ?? user.email ?? '',
          fullName: profile?.full_name ?? null,
          role: profile?.role ?? 'user',
          status: profile?.status ?? 'active',
        }}
      />
    </Suspense>
  );
}

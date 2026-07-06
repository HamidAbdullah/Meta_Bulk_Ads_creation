import { redirect } from 'next/navigation';
import { AppShell, type AppShellUser } from '@/components/layout/app-shell';
import { getFirebaseUserFromCookies, type VerifiedFirebaseUser } from '@/lib/firebase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

type AppProfileRow = {
  email: string;
  full_name: string | null;
  role: string | null;
  status: string | null;
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let firebaseUser: VerifiedFirebaseUser;

  try {
    firebaseUser = await getFirebaseUserFromCookies();
  } catch {
    redirect('/auth/sign-in');
  }

  const admin = createSupabaseAdminClient();
  const { data: profileData } = await admin
    .from('profiles')
    .select('email, full_name, role, status')
    .eq('id', firebaseUser.uid)
    .maybeSingle();
  const profile = profileData as AppProfileRow | null;

  const appUser: AppShellUser = {
    id: firebaseUser.uid,
    email: profile?.email ?? firebaseUser.email,
    fullName: profile?.full_name ?? null,
    role: profile?.role ?? 'user',
    status: profile?.status ?? 'active',
  };

  return <AppShell supabaseUser={appUser}>{children}</AppShell>;
}

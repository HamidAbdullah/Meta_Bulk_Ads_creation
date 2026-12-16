import { redirect } from 'next/navigation';

/** Legacy Briefing/Dashboard → AdPilot Home */
export default function DashboardRedirect() {
  redirect('/home');
}

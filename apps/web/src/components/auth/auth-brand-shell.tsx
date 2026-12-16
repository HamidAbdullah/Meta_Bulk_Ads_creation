import {
  BarChart3,
  Layers,
  Shield,
  Sparkles,
  Upload,
  Zap,
  type LucideIcon,
} from 'lucide-react';

type Feature = {
  icon: LucideIcon;
  title: string;
  desc: string;
};

const features: Feature[] = [
  { icon: Upload, title: 'Bulk ad creation', desc: 'Prepare high-volume campaign uploads' },
  { icon: Layers, title: 'Account ready', desc: 'Facebook identity with a private workspace' },
  { icon: BarChart3, title: 'Campaign control', desc: 'Track jobs and campaign activity' },
  { icon: Zap, title: 'Facebook sign-in', desc: 'One secure identity provider' },
];

export function AuthBrandShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#0f172a] p-12 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(24,119,242,0.35),transparent_32%),radial-gradient(circle_at_80%_0%,rgba(16,185,129,0.2),transparent_28%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(24,119,242,0.35),rgba(15,23,42,0.9)_48%,rgba(2,6,23,0.98))]" />

        <div className="relative">
          <div className="flex items-center gap-3 mb-10">
            <div className="h-11 w-11 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center font-bold text-lg">
              M
            </div>
            <div>
              <p className="font-semibold text-lg">Meta Bulk Ads Studio</p>
              <p className="text-white/70 text-sm">Secure campaign workspace</p>
            </div>
          </div>

          <h1 className="max-w-md text-4xl font-bold tracking-tight leading-tight">
            Sign in to build Meta ads at scale.
          </h1>
          <p className="mt-4 max-w-md text-lg text-white/78">
            Sign in with Facebook, then connect business assets separately when you are ready.
          </p>
        </div>

        <ul className="relative grid grid-cols-2 gap-4 max-w-lg">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <li key={feature.title} className="rounded-lg bg-white/10 backdrop-blur border border-white/10 p-4">
                <Icon className="h-5 w-5 mb-2 text-white/90" />
                <p className="font-medium text-sm">{feature.title}</p>
                <p className="text-xs text-white/70 mt-1">{feature.desc}</p>
              </li>
            );
          })}
        </ul>

        <p className="relative text-xs text-white/55 flex items-center gap-2">
          <Shield className="h-3.5 w-3.5" />
          Firebase Auth · Supabase profiles · Protected dashboard
        </p>
      </div>

      <div className="flex items-center justify-center px-4 py-10 sm:px-8 lg:px-12">
        <div className="w-full max-w-md space-y-8">
          <div className="lg:hidden flex items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-[#1877F2] flex items-center justify-center text-white font-bold">
              M
            </div>
            <div>
              <p className="font-semibold leading-tight">Meta Bulk Ads Studio</p>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                Secure campaign workspace
              </p>
            </div>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}

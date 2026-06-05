'use client';

import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { appLoginUrl } from '@/lib/utils';

export default function LoginPage() {
  useEffect(() => {
    window.location.href = appLoginUrl('/login');
  }, []);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <p className="mt-4 text-muted-foreground">Redirecting to Meta Ad Studio...</p>
      <a href={appLoginUrl('/login')} className="mt-2 text-sm text-primary underline">
        Click here if you are not redirected
      </a>
    </div>
  );
}

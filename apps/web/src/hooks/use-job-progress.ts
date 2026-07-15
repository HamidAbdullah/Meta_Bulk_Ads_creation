'use client';

import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import type { JobProgressEvent } from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { resolveWsBaseUrl } from '@/lib/api';

export function useJobProgress(jobId: string | null) {
  const token = useAuthStore((s) => s.accessToken);
  const [progress, setProgress] = useState<JobProgressEvent | null>(null);

  useEffect(() => {
    if (!jobId || !token) return;

    const socket = io(`${resolveWsBaseUrl()}/jobs`, {
      auth: { token },
      withCredentials: true,
      path: '/socket.io/',
    });
    socket.emit('subscribe', jobId);
    socket.on('progress', (data: JobProgressEvent) => setProgress(data));

    return () => {
      socket.emit('unsubscribe', jobId);
      socket.disconnect();
    };
  }, [jobId, token]);

  return progress;
}

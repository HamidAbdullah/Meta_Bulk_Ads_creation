'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Facebook, RefreshCw, Unplug, UserRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { signInWithFacebookPopup, FacebookAuthError, signOutFirebase } from '@/lib/firebase/facebook-auth';
import { authenticateWithBackend } from '@/lib/auth/facebook-session';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useState } from 'react';

export interface FacebookConnection {
  id: string;
  facebookUserId: string;
  name: string | null;
  email: string | null;
  pictureUrl: string | null;
  tokenStatus: string;
  isPrimary: boolean;
  lastSyncedAt: string | null;
}

interface FacebookConnectionCardProps {
  connection: FacebookConnection;
  compact?: boolean;
}

export function FacebookConnectionCard({ connection, compact }: FacebookConnectionCardProps) {
  const authToken = useAuthStore((s) => s.accessToken);
  const setAuth = useAuthStore((s) => s.setAuth);
  const setFacebook = useAuthStore((s) => s.setFacebook);
  const qc = useQueryClient();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const switchAccount = useMutation({
    mutationFn: async () => {
      if (
        window.location.protocol !== 'https:' &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ) {
        throw new FacebookAuthError('Facebook login requires HTTPS. Use your ngrok URL.');
      }
      if (!isFirebaseConfigured()) throw new Error('Firebase is not configured');
      // Must clear Firebase session first — otherwise popup often closes with a blank `{}` error.
      const fb = await signInWithFacebookPopup(true, {
        clearExistingSession: true,
        businessAuthorization: true,
      });
      return authenticateWithBackend(fb, authToken);
    },
    onSuccess: (session) => {
      if ('accessToken' in session) {
        setAuth({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          user: session.user,
          facebook: session.facebook
            ? {
                id: session.facebook.id,
                name: session.facebook.name,
                email: session.facebook.email,
                pictureUrl: session.facebook.pictureUrl,
              }
            : null,
        });
      }
      toast.success('Facebook account switched');
      qc.invalidateQueries();
    },
    onError: (err) => {
      const message =
        err instanceof FacebookAuthError || err instanceof Error
          ? err.message
          : 'Could not switch account';
      toast.error(message);
    },
  });

  const disconnect = useMutation({
    mutationFn: () => api.delete(`/meta/facebook-accounts/${connection.id}`, authToken),
    onSuccess: async () => {
      setFacebook(null);
      if (isFirebaseConfigured()) {
        try {
          await signOutFirebase();
        } catch {
          /* ignore */
        }
      }
      toast.success('Facebook disconnected');
      setConfirmDisconnect(false);
      qc.invalidateQueries();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Disconnect failed');
    },
  });

  return (
    <>
      <Card className="border-border/60 shadow-sm overflow-hidden">
        <CardHeader className={compact ? 'pb-2' : undefined}>
          <CardTitle className="text-base flex items-center gap-2">
            <Facebook className="h-4 w-4 text-[#1877F2]" />
            Connected as
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            {connection.pictureUrl ? (
              // Remote Facebook avatar URL is not known at build time.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={connection.pictureUrl}
                alt=""
                className="h-14 w-14 rounded-full ring-2 ring-[#1877F2]/20"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center">
                <UserRound className="h-7 w-7 text-muted-foreground" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-semibold truncate">{connection.name ?? 'Facebook User'}</p>
              {connection.email && (
                <p className="text-sm text-muted-foreground truncate">{connection.email}</p>
              )}
              <p className="text-xs text-muted-foreground capitalize mt-0.5">
                Status: {connection.tokenStatus.toLowerCase()}
                {connection.isPrimary && (
                  <span className="ml-2 text-[#1877F2] font-medium">· Active</span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => switchAccount.mutate()}
              disabled={switchAccount.isPending}
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${switchAccount.isPending ? 'animate-spin' : ''}`} />
              Switch Facebook account
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-destructive hover:text-destructive"
              onClick={() => setConfirmDisconnect(true)}
            >
              <Unplug className="h-3.5 w-3.5 mr-1.5" />
              Disconnect Facebook
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disconnect Facebook?</DialogTitle>
            <DialogDescription>
              This removes stored tokens and deactivates synced ad accounts for this connection. You can
              reconnect anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDisconnect(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => disconnect.mutate()}
              disabled={disconnect.isPending}
            >
              {disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

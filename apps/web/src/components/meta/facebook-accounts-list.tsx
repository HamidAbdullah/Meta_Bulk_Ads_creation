'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { useMetaStore } from '@/stores/meta-store';
import { useAuthStore } from '@/stores/auth-store';

interface FacebookAccountRow {
  id: string;
  facebookUserId: string;
  name: string | null;
  email: string | null;
  pictureUrl: string | null;
  tokenStatus: string;
  isPrimary: boolean;
  lastSyncedAt: string | null;
  _count: { metaAdAccounts: number };
}

interface FacebookAccountsListProps {
  authToken: string | null;
  onMessage: (msg: string, isError?: boolean) => void;
}

export function FacebookAccountsList({ authToken, onMessage }: FacebookAccountsListProps) {
  const qc = useQueryClient();
  const { invalidateAccountScoped } = useAccountFilter();
  const setFilterAccountId = useMetaStore((s) => s.setFilterAccountId);
  const setFacebook = useAuthStore((s) => s.setFacebook);

  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ['meta-facebook-accounts'],
    queryFn: () => api.get<FacebookAccountRow[]>('/meta/facebook-accounts', authToken),
    enabled: Boolean(authToken),
  });

  const activate = useMutation({
    mutationFn: (id: string) =>
      api.post(`/meta/facebook-accounts/${id}/activate`, undefined, authToken),
    onSuccess: async (_data, id) => {
      const activated = accounts.find((a) => a.id === id);
      if (activated) {
        setFacebook({
          id: activated.id,
          name: activated.name,
          email: activated.email,
          pictureUrl: activated.pictureUrl,
        });
      }
      setFilterAccountId(null);
      onMessage('Active Meta connection updated. Reloading ad accounts…');
      invalidateAccountScoped();
      await qc.invalidateQueries({ queryKey: ['meta-facebook-accounts'] });
    },
    onError: (err) => {
      onMessage(err instanceof ApiError ? err.message : 'Could not switch connection', true);
    },
  });

  if (isLoading || accounts.length <= 1) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Meta connections</CardTitle>
        <p className="text-sm text-muted-foreground font-normal">
          Multiple Facebook tokens are saved. Choose which one drives ad accounts and pages.
        </p>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {accounts.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 border rounded-md px-3 py-2"
            >
              <div className="flex items-center gap-3 min-w-0">
                {a.pictureUrl && (
                  // Remote Facebook avatar URL is not known at build time.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.pictureUrl} alt="" className="h-9 w-9 rounded-full shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{a.name ?? a.facebookUserId}</p>
                  <p className="text-xs text-muted-foreground">
                    {a._count.metaAdAccounts} ad account(s) ·{' '}
                    <span className="capitalize">{a.tokenStatus.toLowerCase()}</span>
                    {a.isPrimary && (
                      <span className="ml-2 text-[#1877F2] font-medium">Active</span>
                    )}
                  </p>
                </div>
              </div>
              {!a.isPrimary && a.tokenStatus === 'ACTIVE' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => activate.mutate(a.id)}
                  disabled={activate.isPending}
                >
                  Use this connection
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

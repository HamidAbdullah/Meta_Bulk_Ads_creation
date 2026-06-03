'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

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

  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ['meta-facebook-accounts'],
    queryFn: () => api.get<FacebookAccountRow[]>('/meta/facebook-accounts', authToken),
    enabled: Boolean(authToken),
  });

  const activate = useMutation({
    mutationFn: (id: string) =>
      api.post(`/meta/facebook-accounts/${id}/activate`, undefined, authToken),
    onSuccess: () => {
      onMessage('Active Meta connection updated.');
      qc.invalidateQueries({ queryKey: ['meta-facebook-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-status'] });
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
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

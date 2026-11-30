import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { PlatformSupportScope } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

interface SupportTicketItem {
  id: string;
  scopePermission: string;
  reason: string;
  status: string;
  expiresAt: string;
}

export const Route = createFileRoute('/pos/_authenticated/support')({
  beforeLoad: () => {
    if (!authStore.hasPermission('brand:support:authorize')) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(apiQueries.getApiPosSupportTickets()),
  component: PosSupportTicketsPage,
});

function PosSupportTicketsPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const [scope, setScope] = useState<PlatformSupportScope>('platform:support:catalog-override');
  const [reason, setReason] = useState('');

  const { data: resp } = useSuspenseQuery(apiQueries.getApiPosSupportTickets());
  const tickets = (resp.data?.tickets ?? []) as unknown as SupportTicketItem[];

  const createTicketMutation = useMutation({
    mutationFn: async () => {
      await api.POST('/api/pos/support-tickets', {
        body: {
          branchId: session.activeBranchId ?? null,
          scopePermission: scope,
          reason: reason.trim(),
          expiresInHours: 4,
        },
      });
    },
    onSuccess: () => {
      setReason('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/support-tickets',
        ],
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (ticketId: string) => {
      await api.PATCH('/api/pos/support-tickets/{ticketId}/revoke', {
        params: {
          path: {
            ticketId,
          },
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/support-tickets',
        ],
      });
    },
  });

  return (
    <div className='mx-auto max-w-4xl space-y-6'>
      <h1 className='text-xl font-bold'>Just-in-Time (JIT) Platform Support Tickets</h1>

      <Card size='sm'>
        <CardHeader>
          <CardTitle>Authorize Time-Bound Platform Support</CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='flex flex-wrap gap-1.5'>
            {(
              [
                'platform:support:catalog-override',
                'platform:support:branch-override',
                'platform:support:billing-settle',
                'platform:support:loyalty-governance',
              ] as const
            ).map((sc) => (
              <Button
                key={sc}
                size='xs'
                variant={scope === sc ? 'default' : 'outline'}
                onPress={() => setScope(sc)}>
                {sc.replace('platform:support:', '')}
              </Button>
            ))}
          </div>
          <div className='flex gap-2'>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder='Reason (min 5 chars, e.g. Update weekend menu items)'
            />
            <Button
              size='sm'
              onPress={() => createTicketMutation.mutate()}
              isDisabled={reason.trim().length < 5 || createTicketMutation.isPending}>
              Grant 4h Ticket
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className='space-y-2.5'>
        {tickets.map((t) => (
          <Card key={t.id} size='sm'>
            <CardContent className='flex flex-wrap items-center justify-between gap-3 py-3 text-xs'>
              <div className='space-y-0.5'>
                <p className='font-mono font-semibold'>
                  {t.id} • {t.scopePermission}
                </p>
                <p className='text-muted-foreground'>{t.reason}</p>
              </div>
              <div className='flex items-center gap-2'>
                <Badge variant={t.status === 'APPROVED' ? 'default' : 'secondary'}>
                  {t.status}
                </Badge>
                {t.status === 'APPROVED' && (
                  <Button
                    size='xs'
                    variant='destructive'
                    onPress={() => revokeMutation.mutate(t.id)}
                    isDisabled={revokeMutation.isPending}>
                    Revoke
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

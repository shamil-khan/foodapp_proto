import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { apiQueries } from '@/api/endpoints.generated';
import type { TransitionOrderBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api-client';

interface KdsOrderTicket {
  id: string;
  orderSource: string;
  status: string;
  diningTableId: string | null;
  posReceiptNumber: string | null;
  rowVersion: number;
  createdAt: string;
}

const KDS_NEXT_STEP: Record<
  string,
  | {
      label: string;
      toStatus: TransitionOrderBody['toStatus'];
    }
  | undefined
> = {
  PLACED: {
    label: 'Accept Ticket',
    toStatus: 'ACCEPTED',
  },
  ACCEPTED: {
    label: 'Start Prep',
    toStatus: 'PREPARING',
  },
  PREPARING: {
    label: 'Mark Ready',
    toStatus: 'READY_FOR_PICKUP',
  },
  PACKING: {
    label: 'Mark Ready',
    toStatus: 'READY_FOR_PICKUP',
  },
  READY_FOR_PICKUP: {
    label: 'Bump / Complete',
    toStatus: 'COMPLETED',
  },
};

export const Route = createFileRoute('/pos/_authenticated/kds')({
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiPosOrders()),
  component: KdsScreenPage,
});

function KdsScreenPage() {
  const qc = useQueryClient();
  const { data: response } = useSuspenseQuery({
    ...apiQueries.getApiPosOrders(),
    refetchInterval: 5_000,
  });

  const orders =
    (
      response.data as
        | {
            orders?: KdsOrderTicket[];
          }
        | undefined
    )?.orders ?? [];

  const activeTickets = orders.filter(
    (o) =>
      o.status !== 'COMPLETED' &&
      o.status !== 'CANCELLED' &&
      o.status !== 'REJECTED' &&
      o.status !== 'PENDING_PAYMENT',
  );

  const bumpMutation = useMutation({
    mutationFn: async (params: {
      orderId: string;
      toStatus: TransitionOrderBody['toStatus'];
      rowVersion: number;
    }) => {
      await api.PATCH('/api/orders/{id}/status', {
        params: {
          path: {
            id: params.orderId,
          },
        },
        body: {
          toStatus: params.toStatus,
          expectedRowVersion: params.rowVersion,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/orders',
        ],
      });
    },
  });

  return (
    <div className='mx-auto max-w-6xl space-y-4'>
      <div className='flex items-center justify-between'>
        <h1 className='text-xl font-bold'>Kitchen Display System (KDS)</h1>
        <Badge variant='secondary'>{activeTickets.length} Active Tickets</Badge>
      </div>

      {activeTickets.length === 0 ? (
        <Card>
          <CardContent className='py-12 text-center text-sm text-muted-foreground'>
            Kitchen screen clear — no active tickets in queue.
          </CardContent>
        </Card>
      ) : (
        <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
          {activeTickets.map((ticket) => {
            const action = KDS_NEXT_STEP[ticket.status];
            return (
              <Card key={ticket.id} size='sm'>
                <CardHeader>
                  <div className='flex items-center justify-between'>
                    <CardTitle className='font-mono text-base'>
                      #{ticket.posReceiptNumber ?? ticket.id.slice(0, 6)}
                    </CardTitle>
                    <Badge>{ticket.status}</Badge>
                  </div>
                </CardHeader>
                <CardContent className='space-y-3'>
                  <p className='text-xs text-muted-foreground'>
                    {ticket.orderSource} • {new Date(ticket.createdAt).toLocaleTimeString()}
                  </p>
                  {action && (
                    <Button
                      className='w-full'
                      size='sm'
                      onPress={() =>
                        bumpMutation.mutate({
                          orderId: ticket.id,
                          toStatus: action.toStatus,
                          rowVersion: ticket.rowVersion,
                        })
                      }
                      isDisabled={bumpMutation.isPending}>
                      {action.label}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

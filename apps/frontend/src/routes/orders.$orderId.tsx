import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { formatPrice } from '@/lib/format';
import { subscribeOrderStream } from '@/lib/sse-order-stream';

interface OrderDetailPayload {
  order: {
    id: string;
    status: string;
    orderSource: string;
    paymentMethod: string;
    subtotal: string;
    vatTotal: string;
    deliveryFee: string;
    loyaltyDiscountGbp: string;
    totalAmount: string;
    createdAt: string;
  };
  items: Array<{
    id: string;
    nameSnapshot: string;
    quantity: number;
    lineTotal: string;
  }>;
  timeline: Array<{
    eventId: string;
    eventType: string;
    occurredAt: string;
  }>;
}

export const Route = createFileRoute('/orders/$orderId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      apiQueries.getApiOrdersById({
        path: {
          id: params.orderId,
        },
      }),
    ),
  component: LiveOrderTrackerPage,
});

function LiveOrderTrackerPage() {
  const { orderId } = Route.useParams();
  const qc = useQueryClient();
  const [streamConnected, setStreamConnected] = useState(false);

  const { data: response } = useSuspenseQuery(
    apiQueries.getApiOrdersById({
      path: {
        id: orderId,
      },
    }),
  );
  const detail = response.data as unknown as OrderDetailPayload;

  useEffect(() => {
    return subscribeOrderStream({
      orderId,
      onStatusChange: setStreamConnected,
      onEvent: () => {
        void qc.invalidateQueries({
          queryKey: [
            '/api/orders/{id}',
            {
              path: {
                id: orderId,
              },
            },
          ],
        });
      },
    });
  }, [
    orderId,
    qc,
  ]);
  const cancelMutation = useMutation({
    mutationFn: async () => {
      await api.PATCH('/api/orders/{id}/status', {
        params: {
          path: {
            id: orderId,
          },
        },
        body: {
          toStatus: 'CANCELLED',
          reason: 'Cancelled by customer before preparation',
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/orders/{id}',
          {
            path: {
              id: orderId,
            },
          },
        ],
      });
    },
  });

  const canCancel = detail.order.status === 'PENDING_PAYMENT' || detail.order.status === 'PLACED';

  return (
    <main className='mx-auto max-w-2xl space-y-6 p-6'>
      <header className='flex items-center justify-between'>
        <div>
          <h1 className='text-2xl font-bold'>Order #{detail.order.id.slice(0, 8)}</h1>
          <div className='mt-1 flex items-center gap-2'>
            <Badge>{detail.order.status}</Badge>
            <Badge variant={streamConnected ? 'secondary' : 'outline'}>
              <Radio className='size-3' />
              {streamConnected ? 'Live Stream' : 'Reconnecting'}
            </Badge>
          </div>
        </div>
        <Link to='/account/orders' className='text-sm underline'>
          My Orders
        </Link>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Order Summary</CardTitle>
          <CardDescription>
            {detail.order.orderSource} • Paid via {detail.order.paymentMethod}
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-3'>
          {detail.items.map((item) => (
            <div key={item.id} className='flex justify-between text-sm'>
              <span>
                {item.quantity}× {item.nameSnapshot}
              </span>
              <span>{formatPrice(item.lineTotal)}</span>
            </div>
          ))}
          <div className='border-t border-border pt-2 text-sm space-y-1'>
            <div className='flex justify-between text-muted-foreground'>
              <span>Subtotal & VAT</span>
              <span>
                {formatPrice(detail.order.subtotal)} + {formatPrice(detail.order.vatTotal)}
              </span>
            </div>
            <div className='flex justify-between font-bold'>
              <span>Total</span>
              <span>{formatPrice(detail.order.totalAmount)}</span>
            </div>
          </div>

          {canCancel && (
            <Button
              variant='destructive'
              size='sm'
              onPress={() => cancelMutation.mutate()}
              isDisabled={cancelMutation.isPending}>
              Cancel Order
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Live Kitchen Timeline</CardTitle>
        </CardHeader>
        <CardContent className='space-y-2'>
          {detail.timeline.map((ev) => (
            <div
              key={ev.eventId}
              className='flex items-center justify-between rounded-2xl bg-muted px-3 py-2 text-xs'>
              <span className='font-medium'>{ev.eventType}</span>
              <span className='text-muted-foreground'>
                {new Date(ev.occurredAt).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}

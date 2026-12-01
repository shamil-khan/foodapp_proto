import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { CheckCircle2, Printer, Radio, Receipt } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { formatPrice } from '@/lib/format';
import { subscribeOrderStream } from '@/lib/sse-order-stream';

interface OrderDetailDto {
  id: string;
  orderNumber?: string;
  status: string;
  orderSource: string;
  paymentMethod: string;
  subtotal: string;
  vatTotal: string;
  deliveryFee: string;
  discountTotal?: string;
  loyaltyDiscountGbp?: string;
  totalAmount: string;
  createdAt: string;
  items: Array<{
    id: string;
    itemName?: string;
    nameSnapshot?: string;
    quantity: number;
    frozenPrice?: string;
    lineTotal?: string;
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
  component: OrderReceiptPage,
});

function OrderReceiptPage() {
  const { orderId } = Route.useParams();
  const qc = useQueryClient();
  const [streamConnected, setStreamConnected] = useState(false);

  const { data: resp } = useSuspenseQuery(
    apiQueries.getApiOrdersById({
      path: {
        id: orderId,
      },
    }),
  );
  const raw = resp.data as unknown as
    | (OrderDetailDto & {
        order?: OrderDetailDto;
      })
    | undefined;
  const order = raw?.order ?? raw;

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

  if (!order) return null;

  const canCancel = order.status === 'PENDING_PAYMENT' || order.status === 'PLACED';

  return (
    <CustomerShell>
      <div className='mx-auto max-w-xl space-y-6 py-4'>
        <div className='flex items-center justify-between print:hidden'>
          <Link to='/' className='text-sm underline'>
            Back to Storefront
          </Link>
          <div className='flex items-center gap-2'>
            <Link to='/account/orders' className='text-sm underline'>
              My Orders
            </Link>
            <Button size='sm' onPress={() => window.print()}>
              <Printer className='size-4' />
              Print Receipt
            </Button>
          </div>
        </div>

        <Card className='border-border shadow-xs print:border-none print:shadow-none'>
          <CardHeader className='border-b border-border pb-4'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                <Receipt className='size-5 text-primary' />
                <CardTitle>Order Receipt</CardTitle>
              </div>
              <div className='flex items-center gap-1.5'>
                <Badge>{order.status}</Badge>
                <Badge variant={streamConnected ? 'secondary' : 'outline'} className='print:hidden'>
                  <Radio className='size-3' />
                  {streamConnected ? 'Live' : 'Syncing'}
                </Badge>
              </div>
            </div>
            <p className='font-mono text-muted-foreground text-xs'>
              Ref: {order.orderNumber ?? order.id} • {new Date(order.createdAt).toLocaleString()}
            </p>
          </CardHeader>

          <CardContent className='space-y-4 pt-4'>
            <div className='flex items-center gap-2 rounded-2xl bg-emerald-500/10 p-3 text-emerald-700 text-xs dark:text-emerald-300'>
              <CheckCircle2 className='size-4 shrink-0' />
              <span>
                {(order.orderSource ?? '').replace('_', ' ')} • Paid via {order.paymentMethod}
              </span>
            </div>

            <div className='space-y-2 border-b border-border pb-3'>
              {(order.items ?? []).map((line) => {
                const label = line.itemName ?? line.nameSnapshot ?? 'Menu Item';
                const total = line.lineTotal ?? Number(line.frozenPrice ?? 0) * line.quantity;
                return (
                  <div key={line.id} className='flex items-center justify-between text-sm'>
                    <span>
                      {line.quantity} × {label}
                    </span>
                    <span className='font-medium'>{formatPrice(total)}</span>
                  </div>
                );
              })}
            </div>

            <div className='space-y-1.5 text-sm'>
              <div className='flex justify-between text-muted-foreground'>
                <span>Subtotal</span>
                <span>{formatPrice(order.subtotal)}</span>
              </div>
              <div className='flex justify-between text-muted-foreground'>
                <span>UK VAT (Included)</span>
                <span>{formatPrice(order.vatTotal)}</span>
              </div>
              {Number(order.deliveryFee ?? 0) > 0 && (
                <div className='flex justify-between text-muted-foreground'>
                  <span>Delivery Fee</span>
                  <span>{formatPrice(order.deliveryFee)}</span>
                </div>
              )}
              <div className='flex justify-between border-t border-border pt-2 font-bold text-base'>
                <span>Total Paid</span>
                <span>{formatPrice(order.totalAmount)}</span>
              </div>
            </div>

            {canCancel && (
              <div className='pt-2 print:hidden'>
                <Button
                  variant='destructive'
                  size='sm'
                  onPress={() => cancelMutation.mutate()}
                  isDisabled={cancelMutation.isPending}>
                  Cancel Order
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </CustomerShell>
  );
}

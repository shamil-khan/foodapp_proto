import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { SettlePosOrderBody, TransitionOrderBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

interface PosOrderSummary {
  id: string;
  currencyCode?: string;
  orderSource: string;
  status: string;
  paymentMethod: string;
  totalAmount: string;
  posReceiptNumber: string | null;
  rowVersion: number;
  createdAt: string;
}

const NEXT_STATUS_BY_CURRENT: Record<string, TransitionOrderBody['toStatus'] | undefined> = {
  PLACED: 'ACCEPTED',
  ACCEPTED: 'PREPARING',
  PREPARING: 'READY_FOR_PICKUP',
  PACKING: 'READY_FOR_PICKUP',
  READY_FOR_PICKUP: 'COMPLETED',
  OUT_FOR_DELIVERY: 'COMPLETED',
};

export const Route = createFileRoute('/pos/_authenticated/orders')({
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiPosOrders()),
  component: PosOrdersPage,
});

function PosOrdersPage() {
  const qc = useQueryClient();
  const [tipByOrder, setTipByOrder] = useState<Record<string, string>>({});
  const { data: response } = useSuspenseQuery({
    ...apiQueries.getApiPosOrders(),
    refetchInterval: 8_000,
  });

  const orders =
    (
      response.data as
        | {
            orders?: PosOrderSummary[];
          }
        | undefined
    )?.orders ?? [];

  const transitionMutation = useMutation({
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

  const settleMutation = useMutation({
    mutationFn: async (params: {
      orderId: string;
      paymentMethod: SettlePosOrderBody['paymentMethod'];
      rowVersion: number;
    }) => {
      const tipAmount = Number(tipByOrder[params.orderId] ?? 0) || 0;
      await api.POST('/api/pos/orders/{id}/settle', {
        params: {
          path: {
            id: params.orderId,
          },
        },
        body: {
          paymentMethod: params.paymentMethod,
          tipAmount,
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

  const canSettle = authStore.hasPermission('orders:settle');
  const canTransition = authStore.hasPermission('orders:place');

  return (
    <div className='mx-auto max-w-5xl space-y-4'>
      <h1 className='text-xl font-bold'>Active Branch Orders ({orders.length})</h1>

      {(transitionMutation.isError || settleMutation.isError) && (
        <p className='text-xs text-destructive'>
          {transitionMutation.error?.message ?? settleMutation.error?.message}
        </p>
      )}

      <div className='grid gap-4 md:grid-cols-2'>
        {orders.map((order) => {
          const nextStatus = NEXT_STATUS_BY_CURRENT[order.status];
          const isTerminal =
            order.status === 'COMPLETED' ||
            order.status === 'CANCELLED' ||
            order.status === 'REJECTED';

          return (
            <Card key={order.id} size='sm'>
              <CardHeader>
                <div className='flex items-center justify-between gap-2'>
                  <CardTitle className='font-mono text-sm'>
                    #{order.posReceiptNumber ?? order.id.slice(0, 8)}
                  </CardTitle>
                  <Badge variant={isTerminal ? 'secondary' : 'default'}>{order.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className='space-y-3'>
                <div className='flex items-center justify-between text-xs text-muted-foreground'>
                  <span>
                    {order.orderSource} • {order.paymentMethod}
                  </span>
                  <span className='text-sm font-bold text-foreground'>
                    {formatPrice(order.totalAmount, order.currencyCode)}
                  </span>
                </div>

                {!isTerminal && (
                  <div className='flex flex-wrap items-center gap-2'>
                    {canTransition && nextStatus && (
                      <Button
                        size='xs'
                        variant='outline'
                        onPress={() =>
                          transitionMutation.mutate({
                            orderId: order.id,
                            toStatus: nextStatus,
                            rowVersion: order.rowVersion,
                          })
                        }
                        isDisabled={transitionMutation.isPending}>
                        Advance → {nextStatus.replaceAll('_', ' ')}
                      </Button>
                    )}

                    {canSettle && (
                      <>
                        <Input
                          type='number'
                          min={0}
                          step='0.50'
                          value={tipByOrder[order.id] ?? ''}
                          onChange={(e) =>
                            setTipByOrder((prev) => ({
                              ...prev,
                              [order.id]: e.target.value,
                            }))
                          }
                          placeholder='Tip'
                          className='h-6 w-20 text-xs'
                        />
                        <Button
                          size='xs'
                          onPress={() =>
                            settleMutation.mutate({
                              orderId: order.id,
                              paymentMethod: 'CARD_TERMINAL',
                              rowVersion: order.rowVersion,
                            })
                          }
                          isDisabled={settleMutation.isPending}>
                          Settle Card
                        </Button>
                        <Button
                          size='xs'
                          variant='secondary'
                          onPress={() =>
                            settleMutation.mutate({
                              orderId: order.id,
                              paymentMethod: 'CASH',
                              rowVersion: order.rowVersion,
                            })
                          }
                          isDisabled={settleMutation.isPending}>
                          Settle Cash
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

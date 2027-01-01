import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { OrderLineInput } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { formatPrice } from '@/lib/format';

interface KioskMenuSnapshot {
  brandName?: string;
  currencyCode?: string;
  branchName?: string;
  categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      effectivePrice?: number | string;
      basePrice: number | string;
      isAvailable?: boolean;
    }>;
  }>;
}

export const Route = createFileRoute('/pos/_authenticated/kiosk')({
  loader: ({ context }) => {
    const branchId = context.auth.getSession()?.activeBranchId ?? '';
    return context.queryClient.ensureQueryData(
      apiQueries.getApiCatalogBranchesByBranchIdMenu({
        path: {
          branchId,
        },
      }),
    );
  },
  component: SelfOrderKioskPage,
});

function SelfOrderKioskPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const branchId = session.activeBranchId ?? '';

  const [basket, setBasket] = useState<
    Array<
      OrderLineInput & {
        name: string;
        price: number;
      }
    >
  >([]);
  const [completedOrderNumber, setCompletedOrderNumber] = useState<string | null>(null);

  const { data: menuResp } = useSuspenseQuery(
    apiQueries.getApiCatalogBranchesByBranchIdMenu({
      path: {
        branchId,
      },
    }),
  );
  const menu = menuResp.data as unknown as KioskMenuSnapshot;
  const currencyCode = menu?.currencyCode;

  const submitKioskOrder = useMutation({
    mutationFn: async () => {
      const { data } = await api.POST('/api/pos/orders', {
        body: {
          clientOrderId: `KIOSK-${crypto.randomUUID().slice(0, 10)}`,
          orderSource: 'TAKEAWAY',
          items: basket.map((b) => ({
            catalogItemId: b.catalogItemId,
            quantity: b.quantity,
            modifierIds: [],
          })),
        },
      });
      return data as {
        orderId: string;
      };
    },
    onSuccess: (res) => {
      setBasket([]);
      setCompletedOrderNumber(res.orderId.slice(0, 6).toUpperCase());
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/orders',
        ],
      });
    },
  });

  const addKioskItem = (item: { id: string; name: string; price: number }) => {
    setCompletedOrderNumber(null);
    setBasket((prev) => {
      const found = prev.find((l) => l.catalogItemId === item.id);
      if (found) {
        return prev.map((l) =>
          l.catalogItemId === item.id
            ? {
                ...l,
                quantity: l.quantity + 1,
              }
            : l,
        );
      }
      return [
        ...prev,
        {
          catalogItemId: item.id,
          quantity: 1,
          name: item.name,
          price: item.price,
        },
      ];
    });
  };

  const totalAmount = basket.reduce((acc, i) => acc + i.price * i.quantity, 0);

  return (
    <div className='mx-auto max-w-5xl space-y-6 py-4'>
      <header className='text-center space-y-1'>
        <h1 className='text-3xl font-bold'>
          {menu?.brandName ?? 'Self-Order'} Kiosk — {menu?.branchName ?? session.activeBranchKey}
        </h1>
        <p className='text-sm text-muted-foreground'>
          Tap items below to start your takeaway order
        </p>
      </header>

      {completedOrderNumber && (
        <Card className='border-primary bg-primary/5 text-center'>
          <CardContent className='py-6 space-y-2'>
            <Badge>Order Sent to Kitchen</Badge>
            <p className='text-2xl font-bold'>Collection Number #{completedOrderNumber}</p>
            <p className='text-xs text-muted-foreground'>
              Please collect your receipt and watch the pickup screen.
            </p>
          </CardContent>
        </Card>
      )}

      <div className='grid gap-6 lg:grid-cols-[1fr_320px]'>
        <div className='space-y-5'>
          {(menu?.categories ?? []).map((cat) => (
            <section key={cat.id} className='space-y-2.5'>
              <h2 className='text-lg font-semibold'>{cat.name}</h2>
              <div className='grid gap-3 sm:grid-cols-2'>
                {cat.items.map((item) => {
                  const price = Number(item.effectivePrice ?? item.basePrice);
                  return (
                    <Card key={item.id} size='sm'>
                      <CardHeader>
                        <div className='flex items-center justify-between'>
                          <CardTitle>{item.name}</CardTitle>
                          <span className='font-bold'>{formatPrice(price, currencyCode)}</span>
                        </div>
                      </CardHeader>
                      <CardContent className='space-y-2'>
                        {item.description && (
                          <p className='text-xs text-muted-foreground'>{item.description}</p>
                        )}
                        <Button
                          size='sm'
                          className='w-full'
                          isDisabled={item.isAvailable === false}
                          onPress={() =>
                            addKioskItem({
                              id: item.id,
                              name: item.name,
                              price,
                            })
                          }>
                          {item.isAvailable === false ? 'Unavailable' : 'Add to Order'}
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <Card size='sm' className='h-fit'>
          <CardHeader>
            <CardTitle>Your Kiosk Order</CardTitle>
          </CardHeader>
          <CardContent className='space-y-3'>
            {basket.length === 0 ? (
              <p className='text-xs text-muted-foreground'>No items selected yet.</p>
            ) : (
              <div className='space-y-2 text-xs'>
                {basket.map((b) => (
                  <div key={b.catalogItemId} className='flex justify-between'>
                    <span>
                      {b.quantity}× {b.name}
                    </span>
                    <span className='font-semibold'>
                      {formatPrice(b.price * b.quantity, currencyCode)}
                    </span>
                  </div>
                ))}
                <div className='flex justify-between border-t border-border pt-2 text-sm font-bold'>
                  <span>Total</span>
                  <span>{formatPrice(totalAmount, currencyCode)}</span>
                </div>
              </div>
            )}

            <Button
              className='w-full'
              onPress={() => submitKioskOrder.mutate()}
              isDisabled={basket.length === 0 || submitKioskOrder.isPending}>
              {submitKioskOrder.isPending ? 'Submitting...' : 'Pay & Send Order'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

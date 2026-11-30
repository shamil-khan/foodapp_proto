import { useMutation, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ShoppingBag, Tag } from 'lucide-react';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { CheckoutOrderBody, OrderLineInput } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

interface BranchMenuSnapshot {
  branchId: string;
  restaurantName: string;
  branchName: string;
  categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      basePrice: string;
      effectivePrice: string;
      isAvailable: boolean;
      allergenFlags: string[];
      ingredientTags: string[];
    }>;
  }>;
}

interface ResolvedBranchPayload {
  branch: {
    id: string;
    name: string;
    city: string;
    postcodeSector: string;
    operationalStatus: string;
    kitchenType: string;
    dropPointConfig: {
      label: string;
      areaLocality?: string;
      instructions?: string;
    } | null;
  };
  brand: {
    name: string;
    handle: string;
  };
}

export const Route = createFileRoute('/$brandHandle/$city/$branch')({
  loader: async ({ context, params }) => {
    const resolved = await context.queryClient.ensureQueryData(
      apiQueries.getApiBrandsByBrandByCityByBranch({
        path: {
          brand: params.brandHandle,
          city: params.city,
          branch: params.branch,
        },
      }),
    );
    const payload = resolved.data as unknown as ResolvedBranchPayload | undefined;
    if (payload?.branch?.id) {
      await context.queryClient.ensureQueryData(
        apiQueries.getApiCatalogBranchesByBranchIdMenu({
          path: {
            branchId: payload.branch.id,
          },
        }),
      );
    }
    return resolved;
  },
  component: BranchStorefrontMenuPage,
});
function BranchStorefrontMenuPage() {
  const { brandHandle, city, branch } = Route.useParams();
  const navigate = useNavigate();
  const session = authStore.getSession();

  const [tagFilter, setTagFilter] = useState('');
  const [cartLines, setCartLines] = useState<OrderLineInput[]>([]);
  const [orderSource, setOrderSource] = useState<'ONLINE_DELIVERY' | 'TAKEAWAY' | 'DINE_IN'>(
    'ONLINE_DELIVERY',
  );
  const [paymentMode, setPaymentMode] =
    useState<CheckoutOrderBody['paymentMode']>('ONLINE_GATEWAY');
  const [promoCode, setPromoCode] = useState('');
  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState(0);

  const { data: branchResp } = useSuspenseQuery(
    apiQueries.getApiBrandsByBrandByCityByBranch({
      path: {
        brand: brandHandle,
        city,
        branch,
      },
    }),
  );
  const resolved = branchResp.data as unknown as ResolvedBranchPayload;
  const branchId = resolved.branch.id;

  const { data: menuResp } = useSuspenseQuery(
    apiQueries.getApiCatalogBranchesByBranchIdMenu({
      path: {
        branchId,
      },
      query: tagFilter.trim()
        ? {
            tag: tagFilter.trim(),
          }
        : undefined,
    }),
  );
  const menu = menuResp.data as unknown as BranchMenuSnapshot;

  const previewQuery = useQuery({
    queryKey: [
      'order-preview',
      branchId,
      orderSource,
      promoCode,
      cartLines,
    ],
    enabled: cartLines.length > 0,
    queryFn: async () => {
      const { data } = await api.POST('/api/orders/preview', {
        body: {
          branchId,
          orderSource,
          promoCode: promoCode.trim() || undefined,
          items: cartLines,
        },
      });
      return data as Record<string, unknown>;
    },
  });

  const syncCartMutation = useMutation({
    mutationFn: async (nextLines: OrderLineInput[]) => {
      if (session?.actorSource !== ActorSource.CUSTOMER) return;
      await api.PUT('/api/orders/cart/{branchId}', {
        params: {
          path: {
            branchId,
          },
        },
        body: {
          orderSource,
          promoCode: promoCode.trim() || undefined,
          lines: nextLines,
        },
      });
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.POST('/api/orders/checkout', {
        body: {
          branchId,
          orderSource,
          paymentMode,
          promoCode: promoCode.trim() || undefined,
          loyaltyPointsToRedeem: loyaltyPointsToRedeem > 0 ? loyaltyPointsToRedeem : undefined,
          loyaltyWalletScope: 'PLATFORM',
          items: cartLines,
        },
      });
      return data as {
        orderId: string;
      };
    },
    onSuccess: async (data) => {
      setCartLines([]);
      await navigate({
        to: '/orders/$orderId',
        params: {
          orderId: data.orderId,
        },
      });
    },
  });
  const updateItemQty = (menuItemId: string, delta: number) => {
    setCartLines((prev) => {
      const existing = prev.find((l) => l.menuItemId === menuItemId);
      const nextQty = (existing?.quantity ?? 0) + delta;
      const next =
        nextQty <= 0
          ? prev.filter((l) => l.menuItemId !== menuItemId)
          : existing
            ? prev.map((l) =>
                l.menuItemId === menuItemId
                  ? {
                      ...l,
                      quantity: nextQty,
                    }
                  : l,
              )
            : [
                ...prev,
                {
                  menuItemId,
                  quantity: nextQty,
                },
              ];
      syncCartMutation.mutate(next);
      return next;
    });
  };

  const totalCount = cartLines.reduce((acc, l) => acc + l.quantity, 0);

  return (
    <main className='mx-auto max-w-5xl space-y-6 p-6 pb-24'>
      <header className='flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5'>
        <div className='space-y-1'>
          <div className='flex items-center gap-2'>
            <h1 className='text-2xl font-bold'>
              {resolved.brand.name} — {resolved.branch.name}
            </h1>
            <Badge>{resolved.branch.operationalStatus}</Badge>
          </div>
          <p className='text-sm text-muted-foreground'>
            {resolved.branch.city} • {resolved.branch.postcodeSector}
          </p>
          {resolved.branch.dropPointConfig && (
            <p className='text-xs text-muted-foreground'>
              Collection Drop-Point: {resolved.branch.dropPointConfig.label}
            </p>
          )}
        </div>

        <div className='flex items-center gap-3'>
          <Link
            to='/$brandHandle'
            params={{
              brandHandle,
            }}
            className='text-sm underline'>
            All Locations
          </Link>

          <SheetTrigger>
            <Button>
              <ShoppingBag className='size-4' />
              Basket ({totalCount})
            </Button>
            <SheetContent side='right' className='w-full sm:max-w-md'>
              <SheetHeader>
                <SheetTitle>Your Order Basket</SheetTitle>
                <SheetDescription>
                  {resolved.brand.name} ({resolved.branch.name})
                </SheetDescription>
              </SheetHeader>

              <div className='flex-1 space-y-4 overflow-y-auto px-6'>
                <div className='flex gap-1.5'>
                  {(
                    [
                      'ONLINE_DELIVERY',
                      'TAKEAWAY',
                      'DINE_IN',
                    ] as const
                  ).map((mode) => (
                    <Button
                      key={mode}
                      size='xs'
                      variant={orderSource === mode ? 'default' : 'outline'}
                      onPress={() => setOrderSource(mode)}>
                      {mode.replace('_', ' ')}
                    </Button>
                  ))}
                </div>
                {cartLines.length === 0 ? (
                  <p className='text-sm text-muted-foreground'>Your basket is empty.</p>
                ) : (
                  <div className='space-y-2'>
                    {cartLines.map((line) => (
                      <div
                        key={line.menuItemId}
                        className='flex items-center justify-between rounded-2xl border border-border p-3'>
                        <span className='font-mono text-xs'>
                          Item {line.menuItemId.slice(0, 8)} × {line.quantity}
                        </span>
                        <div className='flex gap-1'>
                          <Button
                            size='icon-xs'
                            variant='outline'
                            onPress={() => updateItemQty(line.menuItemId, -1)}>
                            -
                          </Button>
                          <Button
                            size='icon-xs'
                            variant='outline'
                            onPress={() => updateItemQty(line.menuItemId, 1)}>
                            +
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className='space-y-2'>
                  <Input
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder='Promo code (optional)'
                  />
                  <Input
                    type='number'
                    min={0}
                    value={String(loyaltyPointsToRedeem)}
                    onChange={(e) => setLoyaltyPointsToRedeem(Number(e.target.value) || 0)}
                    placeholder='Loyalty points to redeem'
                  />
                </div>
                <div className='flex flex-wrap gap-1.5'>
                  {(
                    [
                      'ONLINE_GATEWAY',
                      'COD',
                      'CASH',
                    ] as const
                  ).map((pm) => (
                    <Button
                      key={pm}
                      size='xs'
                      variant={paymentMode === pm ? 'default' : 'outline'}
                      onPress={() => setPaymentMode(pm)}>
                      {pm}
                    </Button>
                  ))}
                </div>
                {previewQuery.data && (
                  <div className='rounded-2xl bg-muted p-3 text-xs space-y-1'>
                    <div className='flex justify-between'>
                      <span>Subtotal</span>
                      <span>{formatPrice(previewQuery.data.subtotal)}</span>
                    </div>
                    <div className='flex justify-between'>
                      <span>UK VAT</span>
                      <span>{formatPrice(previewQuery.data.vatTotal)}</span>
                    </div>
                    <div className='flex justify-between font-bold'>
                      <span>Total</span>
                      <span>{formatPrice(previewQuery.data.totalAmount)}</span>
                    </div>
                  </div>
                )}
                {checkoutMutation.isError && (
                  <p className='text-xs text-destructive'>{checkoutMutation.error.message}</p>
                )}
              </div>

              <SheetFooter>
                {session?.actorSource === ActorSource.CUSTOMER ? (
                  <Button
                    className='w-full'
                    onPress={() => checkoutMutation.mutate()}
                    isDisabled={cartLines.length === 0 || checkoutMutation.isPending}>
                    {checkoutMutation.isPending ? 'Placing Order...' : 'Place Order'}
                  </Button>
                ) : (
                  <LinkButton href='/account/login' className='w-full'>
                    Sign In with Mobile to Checkout
                  </LinkButton>
                )}
              </SheetFooter>
            </SheetContent>
          </SheetTrigger>
        </div>
      </header>

      <div className='flex items-center gap-2'>
        <Tag className='size-4 text-muted-foreground' />
        <Input
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          placeholder='Filter by dietary/ingredient tag (e.g. #halal, #vegan, #spicy)'
          className='max-w-sm'
        />
      </div>

      {(menu?.categories ?? []).map((category) => (
        <section key={category.id} className='space-y-3'>
          <h2 className='text-lg font-semibold'>{category.name}</h2>
          <div className='grid gap-4 sm:grid-cols-2'>
            {category.items.map((item) => {
              const qty = cartLines.find((l) => l.menuItemId === item.id)?.quantity ?? 0;
              return (
                <Card key={item.id} size='sm'>
                  <CardHeader>
                    <div className='flex items-start justify-between gap-2'>
                      <CardTitle>{item.name}</CardTitle>
                      <span className='font-semibold'>{formatPrice(item.effectivePrice)}</span>
                    </div>
                  </CardHeader>
                  <CardContent className='space-y-3'>
                    {item.description && (
                      <p className='text-xs text-muted-foreground'>{item.description}</p>
                    )}
                    <div className='flex flex-wrap gap-1'>
                      {item.ingredientTags.map((t) => (
                        <Badge key={t} variant='secondary'>
                          {t}
                        </Badge>
                      ))}
                      {item.allergenFlags.map((a) => (
                        <Badge key={a} variant='outline'>
                          {a}
                        </Badge>
                      ))}
                    </div>
                    <div className='flex items-center justify-end gap-2'>
                      {qty > 0 && (
                        <>
                          <Button
                            size='xs'
                            variant='outline'
                            onPress={() => updateItemQty(item.id, -1)}>
                            -
                          </Button>
                          <span className='text-xs font-semibold'>{qty}</span>
                        </>
                      )}
                      <Button
                        size='xs'
                        isDisabled={!item.isAvailable}
                        onPress={() => updateItemQty(item.id, 1)}>
                        {item.isAvailable ? 'Add' : 'Sold Out'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}

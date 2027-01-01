import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Heart,
  LogIn,
  LogOut,
  Menu,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  User,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState, useSyncExternalStore } from 'react';
import type { CheckoutOrderBody } from '@/api/models.generated';
import { LocationPickerSheet } from '@/components/storefront/location-picker-sheet';
import { Button, LinkButton } from '@/components/ui/button';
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
import { type CustomerBasketState, customerBasketStore } from '@/lib/customer-basket-store';
import { formatPrice } from '@/lib/format';
import { logger } from '@/logger';

export interface CustomerShellProps {
  children: ReactNode;
}

async function submitBasketCheckout(params: {
  readonly basket: CustomerBasketState;
  readonly paymentMethod: CheckoutOrderBody['paymentMethod'];
  readonly promoCode: string;
}): Promise<{
  orderId: string;
}> {
  if (!params.basket.branchId) {
    throw new Error('No branch selected');
  }
  const requestBody: CheckoutOrderBody = {
    branchId: params.basket.branchId,
    orderSource: params.basket.orderSource,
    paymentMethod: params.paymentMethod,
    promoCode: params.promoCode.trim() || undefined,
    loyaltyWalletScope: 'PLATFORM',
    items: params.basket.lines.map((l) => ({
      catalogItemId: l.catalogItemId,
      quantity: l.quantity,
      modifierIds: [],
    })),
  };

  logger.info('Submitting storefront checkout', {
    branchId: requestBody.branchId,
    orderSource: requestBody.orderSource,
    paymentMethod: requestBody.paymentMethod,
    itemCount: requestBody.items?.length ?? 0,
  });

  try {
    const res = await api.POST('/api/orders/checkout', {
      body: requestBody,
    });
    const payload = res.data as
      | {
          orderId?: string;
          id?: string;
          order?: {
            id: string;
          };
        }
      | undefined;
    const orderId = payload?.orderId ?? payload?.id ?? payload?.order?.id;
    if (!orderId) {
      logger.error('Checkout response missing orderId', {
        payload,
      });
      throw new Error('Order created without an order ID.');
    }
    return {
      orderId,
    };
  } catch (err) {
    logger.error('Storefront checkout failed: {msg}', {
      msg: err instanceof Error ? err.message : String(err),
      requestBody,
    });
    throw err;
  }
}

function BasketLineRow({
  line,
  basket,
}: {
  readonly line: CustomerBasketState['lines'][number];
  readonly basket: CustomerBasketState;
}) {
  const adjust = (delta: number) =>
    void customerBasketStore.addOrIncrementItem({
      branch: {
        branchId: basket.branchId ?? '',
        brandHandle: basket.brandHandle ?? '',
        brandName: basket.brandName ?? '',
        currencyCode: basket.currencyCode,
        branchName: basket.branchName ?? '',
        cityKey: basket.cityKey ?? '',
        branchKey: basket.branchKey ?? '',
      },
      item: line,
      delta,
    });

  return (
    <div className='flex items-center justify-between rounded-2xl border border-border p-3'>
      <div className='min-w-0 pr-2'>
        <p className='truncate font-medium text-xs'>{line.name}</p>
        <p className='text-muted-foreground text-xs'>
          {formatPrice(line.unitPrice * line.quantity, basket.currencyCode)}
        </p>
      </div>
      <div className='flex items-center gap-1.5'>
        <Button size='icon-xs' variant='outline' onPress={() => adjust(-1)}>
          -
        </Button>
        <span className='w-4 text-center font-semibold text-xs'>{line.quantity}</span>
        <Button size='icon-xs' variant='outline' onPress={() => adjust(1)}>
          +
        </Button>
      </div>
    </div>
  );
}

interface BasketDrawerBodyProps {
  readonly basket: CustomerBasketState;
  readonly promoCode: string;
  readonly onPromoCodeChange: (val: string) => void;
  readonly paymentMethod: CheckoutOrderBody['paymentMethod'];
  readonly onPaymentMethodChange: (pm: CheckoutOrderBody['paymentMethod']) => void;
  readonly localSubtotal: number;
  readonly previewData?: Record<string, unknown> | null;
  readonly errorText?: string;
}

function BasketDrawerBody({
  basket,
  promoCode,
  onPromoCodeChange,
  paymentMethod,
  onPaymentMethodChange,
  localSubtotal,
  previewData,
  errorText,
}: BasketDrawerBodyProps) {
  if (basket.lines.length === 0) {
    return <p className='text-muted-foreground text-sm'>Your basket is currently empty.</p>;
  }

  const activeCurrency = (previewData?.currencyCode as string | undefined) ?? basket.currencyCode;

  return (
    <>
      <div className='flex items-center justify-between'>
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
              variant={basket.orderSource === mode ? 'default' : 'outline'}
              onPress={() => void customerBasketStore.setOrderSource(mode)}>
              {mode.replace('_', ' ')}
            </Button>
          ))}
        </div>
        <Button
          size='icon-xs'
          variant='ghost'
          onPress={() => void customerBasketStore.clearBasket()}>
          <Trash2 className='size-3.5 text-destructive' />
        </Button>
      </div>

      <div className='space-y-2'>
        {basket.lines.map((line) => (
          <BasketLineRow key={line.catalogItemId} line={line} basket={basket} />
        ))}
      </div>

      <Input
        value={promoCode}
        onChange={(e) => onPromoCodeChange(e.target.value)}
        placeholder='Promo code (optional)'
      />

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
            variant={paymentMethod === pm ? 'default' : 'outline'}
            onPress={() => onPaymentMethodChange(pm)}>
            {pm}
          </Button>
        ))}
      </div>

      <div className='space-y-1 rounded-2xl bg-muted p-3 text-xs'>
        <div className='flex justify-between'>
          <span>Subtotal</span>
          <span>{formatPrice(previewData?.subtotal ?? localSubtotal, activeCurrency)}</span>
        </div>
        {previewData && (
          <>
            <div className='flex justify-between'>
              <span>VAT</span>
              <span>{formatPrice(previewData.vatTotal, activeCurrency)}</span>
            </div>
            <div className='flex justify-between font-bold'>
              <span>Total</span>
              <span>{formatPrice(previewData.totalAmount, activeCurrency)}</span>
            </div>
          </>
        )}
      </div>

      {errorText && (
        <p className='rounded-2xl bg-destructive/10 p-2.5 text-destructive text-xs'>{errorText}</p>
      )}
    </>
  );
}

function GlobalBasketButton() {
  const navigate = useNavigate();
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const basket = useSyncExternalStore(
    customerBasketStore.subscribe,
    customerBasketStore.getSnapshot,
  );
  const [promoCode, setPromoCode] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<CheckoutOrderBody['paymentMethod']>('ONLINE_GATEWAY');

  const lineCount = basket.lines.reduce((sum, l) => sum + l.quantity, 0);
  const localSubtotal = basket.lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

  const previewQuery = useQuery({
    queryKey: [
      'global-basket-preview',
      basket.branchId,
      basket.orderSource,
      promoCode,
      basket.lines,
    ],
    enabled: Boolean(basket.branchId) && basket.lines.length > 0,
    queryFn: async () => {
      if (!basket.branchId) return null;
      const { data } = await api.POST('/api/orders/preview', {
        body: {
          branchId: basket.branchId,
          orderSource: basket.orderSource,
          promoCode: promoCode.trim() || undefined,
          items: basket.lines.map((l) => ({
            catalogItemId: l.catalogItemId,
            quantity: l.quantity,
            modifierIds: [],
          })),
        },
      });
      return data as Record<string, unknown>;
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: () =>
      submitBasketCheckout({
        basket,
        paymentMethod,
        promoCode,
      }),
    onSuccess: async (res) => {
      await customerBasketStore.clearBasket();
      await navigate({
        to: '/orders/$orderId',
        params: {
          orderId: res.orderId,
        },
      });
    },
  });

  const errorText = checkoutMutation.error?.message ?? previewQuery.error?.message;
  const headerDescription = basket.brandName
    ? `${basket.brandName} — ${basket.branchName ?? ''}`
    : 'Add dishes from any kitchen to start an order.';

  return (
    <SheetTrigger>
      <Button size='sm' variant={lineCount > 0 ? 'default' : 'outline'} className='rounded-full'>
        <ShoppingBag className='size-4' />
        <span>Basket{lineCount > 0 ? ` (${lineCount})` : ''}</span>
      </Button>
      <SheetContent side='right' className='w-full sm:max-w-md'>
        <SheetHeader>
          <SheetTitle>Your Order Basket</SheetTitle>
          <SheetDescription>{headerDescription}</SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-4 overflow-y-auto px-6'>
          <BasketDrawerBody
            basket={basket}
            promoCode={promoCode}
            onPromoCodeChange={setPromoCode}
            paymentMethod={paymentMethod}
            onPaymentMethodChange={setPaymentMethod}
            localSubtotal={localSubtotal}
            previewData={previewQuery.data}
            errorText={errorText}
          />
        </div>

        <SheetFooter>
          {basket.lines.length === 0 ? null : session?.actorSource === ActorSource.CUSTOMER ? (
            <Button
              className='w-full'
              onPress={() => checkoutMutation.mutate()}
              isDisabled={checkoutMutation.isPending}>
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
  );
}

function MobileNavDrawer({ isCustomer }: { readonly isCustomer: boolean }) {
  return (
    <SheetTrigger>
      <Button variant='ghost' size='icon-sm' className='md:hidden'>
        <Menu className='size-4' />
        <span className='sr-only'>Menu</span>
      </Button>
      <SheetContent side='left' className='w-72'>
        <SheetHeader>
          <SheetTitle>FoodApp</SheetTitle>
          <SheetDescription>Explore kitchens &amp; manage orders</SheetDescription>
        </SheetHeader>
        <div className='flex flex-col gap-2 px-6 text-sm'>
          <Link to='/' className='rounded-2xl px-3 py-2 hover:bg-muted'>
            Discover Dishes
          </Link>
          <Link to='/search-restaurants' className='rounded-2xl px-3 py-2 hover:bg-muted'>
            Search Restaurants
          </Link>
          <Link to='/register-brand' className='rounded-2xl px-3 py-2 hover:bg-muted'>
            Register Brand
          </Link>
          {isCustomer && (
            <>
              <Link to='/account/orders' className='rounded-2xl px-3 py-2 hover:bg-muted'>
                My Orders
              </Link>
              <Link to='/account/favorites' className='rounded-2xl px-3 py-2 hover:bg-muted'>
                Saved Kitchens
              </Link>
              <Link to='/account/addresses' className='rounded-2xl px-3 py-2 hover:bg-muted'>
                Delivery Addresses
              </Link>
              <Link to='/account/loyalty' className='rounded-2xl px-3 py-2 hover:bg-muted'>
                Loyalty Wallet
              </Link>
            </>
          )}
        </div>
      </SheetContent>
    </SheetTrigger>
  );
}

export function CustomerShell({ children }: CustomerShellProps) {
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const isCustomer = session?.actorSource === ActorSource.CUSTOMER;

  return (
    <div className='min-h-dvh bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-foreground'>
      <header className='sticky top-0 z-30 border-border/60 border-b bg-background/90 backdrop-blur-md'>
        <div className='mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3'>
          <div className='flex items-center gap-2'>
            <MobileNavDrawer isCustomer={isCustomer} />
            <Link
              to='/'
              className='flex items-center gap-2 rounded-full bg-primary/10 px-3.5 py-1.5 font-semibold text-primary text-sm'>
              <Store className='size-4' />
              <span>FoodApp</span>
            </Link>
            <LocationPickerSheet />
          </div>

          <nav className='flex items-center gap-2'>
            <Link
              to='/search-restaurants'
              className='hidden rounded-full px-3 py-1.5 text-muted-foreground text-sm hover:bg-muted md:inline-flex'>
              Search Restaurants
            </Link>

            {isCustomer ? (
              <>
                <Link
                  to='/account/orders'
                  className='hidden rounded-full px-3 py-1.5 text-sm hover:bg-muted md:inline-flex'>
                  Orders
                </Link>
                <Link
                  to='/account/favorites'
                  className='hidden items-center gap-1 rounded-full px-3 py-1.5 text-sm hover:bg-muted md:inline-flex'>
                  <Heart className='size-4 text-rose-500' />
                  <span>Saved</span>
                </Link>
                <Link
                  to='/account/addresses'
                  className='hidden items-center gap-1 rounded-full px-3 py-1.5 text-sm hover:bg-muted md:inline-flex'>
                  <User className='size-4' />
                  <span>Addresses</span>
                </Link>
                <Link
                  to='/account/loyalty'
                  className='hidden items-center gap-1 rounded-full px-3 py-1.5 text-sm hover:bg-muted md:inline-flex'>
                  <Sparkles className='size-4 text-amber-500' />
                  <span>Loyalty</span>
                </Link>
                <Button
                  variant='ghost'
                  size='sm'
                  className='rounded-full'
                  onPress={() => void authStore.clearSession()}>
                  <LogOut className='size-4' />
                </Button>
              </>
            ) : (
              <Link
                to='/account/login'
                className='inline-flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 font-medium text-secondary-foreground text-sm hover:opacity-90'>
                <LogIn className='size-3.5' />
                <span>Sign In</span>
              </Link>
            )}

            <Link
              to='/register-brand'
              className='hidden rounded-full border border-border px-3 py-1.5 font-medium text-xs hover:bg-muted md:inline-flex'>
              Register Brand
            </Link>

            <GlobalBasketButton />
          </nav>
        </div>
      </header>

      <main className='mx-auto max-w-6xl px-4 py-6'>{children}</main>
    </div>
  );
}

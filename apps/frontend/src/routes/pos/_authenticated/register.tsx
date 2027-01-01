import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useRef, useState } from 'react';
import type { OrderLineInput, PlacePosOrderBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { formatPrice } from '@/lib/format';
import { type OfflinePosOrderRecord, posOfflineStore } from '@/lib/idb-pos-queue';
import { usePosOfflineSync } from '@/lib/use-pos-sync';

interface BranchMenuSnapshot {
  branchId: string;
  brandName?: string;
  currencyCode?: string;
  branchName?: string;
  categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      basePrice: number | string;
      effectivePrice?: number | string;
      isAvailable?: boolean;
    }>;
  }>;
}

type TicketLine = OrderLineInput & {
  name: string;
  unitPrice: number;
};

async function fetchBranchMenuWithCache(branchId: string): Promise<BranchMenuSnapshot | null> {
  try {
    const { data } = await api.GET('/api/catalog/branches/{branchId}/menu', {
      params: {
        path: {
          branchId,
        },
      },
    });
    if (data) {
      await posOfflineStore.saveMenuSnapshot(branchId, data);
      return data as unknown as BranchMenuSnapshot;
    }
  } catch {}
  const cached = await posOfflineStore.getMenuSnapshot(branchId);
  return (cached?.snapshot as unknown as BranchMenuSnapshot | undefined) ?? null;
}

async function submitRegisterOrder(params: {
  readonly effectiveOffline: boolean;
  readonly branchId: string;
  readonly brandId: string;
  readonly receiptNumber: string;
  readonly orderSource: 'DINE_IN' | 'TAKEAWAY' | 'POS';
  readonly paymentMethod: 'CARD_TERMINAL' | 'CASH';
  readonly subtotalEstimate: number;
  readonly orderLines: OrderLineInput[];
}): Promise<{
  mode: 'OFFLINE' | 'ONLINE';
  label: string;
}> {
  if (params.effectiveOffline) {
    await posOfflineStore.enqueueOrder({
      clientOrderId: `POS-${crypto.randomUUID().slice(0, 12)}`,
      branchId: params.branchId,
      brandId: params.brandId,
      posTerminalId: 'POS-TERM-01',
      posReceiptNumber: params.receiptNumber,
      occurredAt: new Date().toISOString(),
      orderSource: params.orderSource,
      paymentMethod: params.paymentMethod,
      tipAmount: 0,
      totalEstimate: Number(params.subtotalEstimate.toFixed(2)),
      items: params.orderLines,
      syncStatus: 'PENDING',
      createdAt: new Date().toISOString(),
    });
    return {
      mode: 'OFFLINE',
      label: params.receiptNumber,
    };
  }

  const body: PlacePosOrderBody = {
    clientOrderId: crypto.randomUUID(),
    orderSource: params.orderSource,
    items: params.orderLines,
  };
  const { data } = await api.POST('/api/pos/orders', {
    body,
  });
  const created = data as {
    orderId?: string;
  };
  return {
    mode: 'ONLINE',
    label: created.orderId?.slice(0, 8) ?? 'SENT',
  };
}

function RegisterTicketSidebar(props: {
  readonly effectiveOffline: boolean;
  readonly currencyCode?: string;
  readonly orderSource: 'DINE_IN' | 'TAKEAWAY' | 'POS';
  readonly onChangeSource: (src: 'DINE_IN' | 'TAKEAWAY' | 'POS') => void;
  readonly paymentMethod: 'CARD_TERMINAL' | 'CASH';
  readonly onChangePayment: (pm: 'CARD_TERMINAL' | 'CASH') => void;
  readonly lines: readonly TicketLine[];
  readonly subtotalEstimate: number;
  readonly isPending: boolean;
  readonly errorMessage?: string;
  readonly onClear: () => void;
  readonly onSubmit: () => void;
  readonly queuedOrders: readonly OfflinePosOrderRecord[];
  readonly pendingCount: number;
}) {
  const syncedCount = props.queuedOrders.filter((o) => o.syncStatus === 'SYNCED').length;

  return (
    <aside className='space-y-4'>
      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center justify-between'>
            <span>Current Ticket</span>
            {props.effectiveOffline && <Badge variant='destructive'>Offline Queue</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='flex gap-1.5'>
            {(
              [
                'DINE_IN',
                'TAKEAWAY',
                'POS',
              ] as const
            ).map((src) => (
              <Button
                key={src}
                size='xs'
                variant={props.orderSource === src ? 'default' : 'outline'}
                onPress={() => props.onChangeSource(src)}>
                {src.replace('_', ' ')}
              </Button>
            ))}
          </div>

          {props.effectiveOffline && (
            <div className='flex gap-1.5'>
              {(
                [
                  'CARD_TERMINAL',
                  'CASH',
                ] as const
              ).map((pm) => (
                <Button
                  key={pm}
                  size='xs'
                  variant={props.paymentMethod === pm ? 'default' : 'outline'}
                  onPress={() => props.onChangePayment(pm)}>
                  {pm}
                </Button>
              ))}
            </div>
          )}

          {props.lines.length === 0 ? (
            <p className='text-xs text-muted-foreground'>Tap menu items to build a ticket.</p>
          ) : (
            <div className='space-y-1.5'>
              {props.lines.map((line) => (
                <div
                  key={line.catalogItemId}
                  className='flex items-center justify-between border-b border-border pb-1.5 text-xs'>
                  <span>
                    {line.quantity}× {line.name}
                  </span>
                  <span className='font-medium'>
                    {formatPrice(line.unitPrice * line.quantity, props.currencyCode)}
                  </span>
                </div>
              ))}
              <div className='flex justify-between pt-1 text-sm font-bold'>
                <span>Est. Subtotal</span>
                <span>{formatPrice(props.subtotalEstimate, props.currencyCode)}</span>
              </div>
            </div>
          )}

          {props.errorMessage && <p className='text-xs text-destructive'>{props.errorMessage}</p>}

          <div className='flex gap-2'>
            <Button
              variant='outline'
              size='sm'
              onPress={props.onClear}
              isDisabled={props.lines.length === 0}>
              Clear
            </Button>
            <Button
              className='flex-1'
              size='sm'
              onPress={props.onSubmit}
              isDisabled={props.lines.length === 0 || props.isPending}>
              {props.effectiveOffline ? 'Queue Offline Order' : 'Send to Kitchen'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {props.queuedOrders.length > 0 && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Offline POS Sync Log ({props.queuedOrders.length})</CardTitle>
          </CardHeader>
          <CardContent className='space-y-2 text-xs'>
            {props.queuedOrders.slice(0, 6).map((q) => (
              <div
                key={q.clientOrderId}
                className='flex items-center justify-between rounded-2xl bg-muted px-3 py-2'>
                <span className='font-mono'>{q.posReceiptNumber}</span>
                <Badge variant={q.syncStatus === 'SYNCED' ? 'secondary' : 'outline'}>
                  {q.syncStatus}
                </Badge>
              </div>
            ))}
            <Input
              readOnly
              value={`Pending: ${props.pendingCount} • Synced: ${syncedCount}`}
              className='text-xs'
            />
          </CardContent>
        </Card>
      )}
    </aside>
  );
}

export const Route = createFileRoute('/pos/_authenticated/register')({
  component: PosRegisterPage,
});

function PosRegisterPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const branchId = session.activeBranchId ?? '';
  const brandId = session.brandId ?? '';
  const prevBranchRef = useRef(branchId);

  const [lines, setLines] = useState<TicketLine[]>([]);
  const [orderSource, setOrderSource] = useState<'DINE_IN' | 'TAKEAWAY' | 'POS'>('DINE_IN');
  const [paymentMethod, setPaymentMethod] = useState<'CARD_TERMINAL' | 'CASH'>('CARD_TERMINAL');
  const [offlineSim, setOfflineSim] = useState(false);
  const [receiptCounter, setReceiptCounter] = useState(1001);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  if (prevBranchRef.current !== branchId) {
    prevBranchRef.current = branchId;
    setLines([]);
    setStatusBanner(null);
  }

  const { isOnline, isSyncing, queuedOrders, pendingCount, refreshQueue, flushPending } =
    usePosOfflineSync(branchId);

  const menuQuery = useQuery({
    queryKey: [
      'pos-register-menu',
      branchId,
    ],
    enabled: Boolean(branchId),
    queryFn: () => fetchBranchMenuWithCache(branchId),
  });

  const effectiveOffline = !isOnline || offlineSim;

  const addItem = (item: { id: string; name: string; unitPrice: number }) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.catalogItemId === item.id);
      if (existing) {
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
          modifierIds: [],
          name: item.name,
          unitPrice: item.unitPrice,
        },
      ];
    });
  };

  const subtotalEstimate = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

  const placeOrderMutation = useMutation({
    mutationFn: async () => {
      const receiptNumber = `OFF-${receiptCounter}`;
      if (effectiveOffline) setReceiptCounter((c) => c + 1);
      const res = await submitRegisterOrder({
        effectiveOffline,
        branchId,
        brandId,
        receiptNumber,
        orderSource,
        paymentMethod,
        subtotalEstimate,
        orderLines: lines.map((l) => ({
          catalogItemId: l.catalogItemId,
          quantity: l.quantity,
          modifierIds: l.modifierIds ?? [],
        })),
      });
      if (res.mode === 'OFFLINE') await refreshQueue();
      return res;
    },
    onSuccess: async (res) => {
      setLines([]);
      setStatusBanner(
        res.mode === 'OFFLINE'
          ? `Saved offline receipt ${res.label} to IndexedDB queue`
          : `Order #${res.label} sent to KDS`,
      );
      if (res.mode === 'ONLINE') {
        await qc.invalidateQueries({
          queryKey: [
            '/api/pos/orders',
          ],
        });
      }
    },
  });

  const menu = menuQuery.data;

  return (
    <div className='mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1fr_340px]'>
      <div className='space-y-5'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <h1 className='text-xl font-bold'>
              {menu?.brandName ?? 'POS'} — {menu?.branchName ?? session.activeBranchKey}
            </h1>
            {statusBanner && <p className='text-xs font-medium text-primary'>{statusBanner}</p>}
          </div>

          <div className='flex items-center gap-2'>
            <Button
              size='xs'
              variant={offlineSim ? 'destructive' : 'outline'}
              onPress={() => setOfflineSim((v) => !v)}>
              <WifiOff className='size-3' />
              {offlineSim ? 'Offline Mode Active' : 'Simulate Offline'}
            </Button>
            {pendingCount > 0 && (
              <Button size='xs' onPress={() => void flushPending()} isDisabled={isSyncing}>
                <RefreshCw className='size-3' />
                Sync Queue ({pendingCount})
              </Button>
            )}
          </div>
        </div>

        {(menu?.categories ?? []).map((cat) => (
          <section key={cat.id} className='space-y-2.5'>
            <h2 className='text-sm font-semibold text-muted-foreground'>{cat.name}</h2>
            <div className='grid gap-2.5 sm:grid-cols-2 md:grid-cols-3'>
              {cat.items.map((item) => {
                const price = Number(item.effectivePrice ?? item.basePrice);
                const soldOut = item.isAvailable === false;
                return (
                  <Button
                    key={item.id}
                    variant='outline'
                    className='h-auto flex-col items-start rounded-3xl p-3.5 text-left'
                    isDisabled={soldOut}
                    onPress={() =>
                      addItem({
                        id: item.id,
                        name: item.name,
                        unitPrice: price,
                      })
                    }>
                    <span className='font-semibold'>{item.name}</span>
                    <span className='text-xs text-muted-foreground'>
                      {soldOut ? 'Sold Out' : formatPrice(price, menu?.currencyCode)}
                    </span>
                  </Button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <RegisterTicketSidebar
        effectiveOffline={effectiveOffline}
        currencyCode={menu?.currencyCode}
        orderSource={orderSource}
        onChangeSource={setOrderSource}
        paymentMethod={paymentMethod}
        onChangePayment={setPaymentMethod}
        lines={lines}
        subtotalEstimate={subtotalEstimate}
        isPending={placeOrderMutation.isPending}
        errorMessage={placeOrderMutation.error?.message}
        onClear={() => setLines([])}
        onSubmit={() => placeOrderMutation.mutate()}
        queuedOrders={queuedOrders}
        pendingCount={pendingCount}
      />
    </div>
  );
}

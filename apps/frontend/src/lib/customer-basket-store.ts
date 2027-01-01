import type { OrderLineInput } from '@/api/models.generated';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';
import { appStorage } from '@/lib/storage';
import { logger } from '@/logger';

export interface CustomerBasketLine {
  readonly catalogItemId: string;
  readonly name: string;
  readonly unitPrice: number;
  readonly quantity: number;
  readonly imageUrl?: string | null;
}

export interface CustomerBasketState {
  readonly branchId: string | null;
  readonly brandHandle: string | null;
  readonly brandName: string | null;
  readonly currencyCode: string | null;
  readonly branchName: string | null;
  readonly cityKey: string | null;
  readonly branchKey: string | null;
  readonly orderSource: 'ONLINE_DELIVERY' | 'TAKEAWAY' | 'DINE_IN';
  readonly lines: readonly CustomerBasketLine[];
}

export interface BasketBranchTarget {
  readonly branchId: string;
  readonly brandHandle: string;
  readonly brandName: string;
  readonly currencyCode?: string | null;
  readonly branchName: string;
  readonly cityKey: string;
  readonly branchKey: string;
}

const BASKET_STORAGE_KEY = 'fapp_customer_basket_v2';

const EMPTY_BASKET: CustomerBasketState = {
  branchId: null,
  brandHandle: null,
  brandName: null,
  currencyCode: null,
  branchName: null,
  cityKey: null,
  branchKey: null,
  orderSource: 'ONLINE_DELIVERY',
  lines: [],
};

let basketMemory: CustomerBasketState = EMPTY_BASKET;
let hydrated = false;
const basketListeners = new Set<() => void>();

function notifyBasket() {
  for (const listener of basketListeners) {
    listener();
  }
}

async function syncCartToServer(next: CustomerBasketState): Promise<void> {
  const session = authStore.getSession();
  if (session?.actorSource !== ActorSource.CUSTOMER || !next.branchId || !navigator.onLine) {
    return;
  }
  const apiLines: OrderLineInput[] = next.lines.map((l) => ({
    catalogItemId: l.catalogItemId,
    quantity: l.quantity,
    modifierIds: [],
  }));
  try {
    await api.PUT('/api/orders/cart/{branchId}', {
      params: {
        path: {
          branchId: next.branchId,
        },
      },
      body: {
        orderSource: next.orderSource,
        lines: apiLines,
      },
    });
  } catch (err) {
    logger.warning('Cart server sync skipped: {msg}', {
      branchId: next.branchId,
      msg: err instanceof Error ? err.message : String(err),
    });
  }
}

async function persistBasket(next: CustomerBasketState): Promise<void> {
  basketMemory = next;
  await appStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify(next));
  notifyBasket();
  await syncCartToServer(next);
}

export const customerBasketStore = {
  subscribe(listener: () => void): () => void {
    basketListeners.add(listener);
    return () => {
      basketListeners.delete(listener);
    };
  },

  getSnapshot(): CustomerBasketState {
    return basketMemory;
  },

  async hydrate(): Promise<CustomerBasketState> {
    if (hydrated) return basketMemory;
    hydrated = true;
    const raw = await appStorage.getItem(BASKET_STORAGE_KEY);
    if (raw) {
      try {
        basketMemory = JSON.parse(raw) as CustomerBasketState;
        notifyBasket();
      } catch {
        basketMemory = EMPTY_BASKET;
      }
    }
    return basketMemory;
  },

  async setOrderSource(orderSource: 'ONLINE_DELIVERY' | 'TAKEAWAY' | 'DINE_IN'): Promise<void> {
    await persistBasket({
      ...basketMemory,
      orderSource,
    });
  },

  async addOrIncrementItem(params: {
    readonly branch: BasketBranchTarget;
    readonly item: {
      readonly catalogItemId: string;
      readonly name: string;
      readonly unitPrice: number;
      readonly imageUrl?: string | null;
    };
    readonly delta?: number;
  }): Promise<void> {
    const delta = params.delta ?? 1;
    const isSameBranch = basketMemory.branchId === params.branch.branchId;
    const baseLines = isSameBranch ? basketMemory.lines : [];
    const existing = baseLines.find((l) => l.catalogItemId === params.item.catalogItemId);
    const nextQty = (existing?.quantity ?? 0) + delta;

    const nextLines: CustomerBasketLine[] =
      nextQty <= 0
        ? baseLines.filter((l) => l.catalogItemId !== params.item.catalogItemId)
        : existing
          ? baseLines.map((l) =>
              l.catalogItemId === params.item.catalogItemId
                ? {
                    ...l,
                    quantity: nextQty,
                  }
                : l,
            )
          : [
              ...baseLines,
              {
                catalogItemId: params.item.catalogItemId,
                name: params.item.name,
                unitPrice: params.item.unitPrice,
                quantity: nextQty,
                imageUrl: params.item.imageUrl ?? null,
              },
            ];

    if (nextLines.length === 0) {
      await this.clearBasket();
      return;
    }

    await persistBasket({
      branchId: params.branch.branchId,
      brandHandle: params.branch.brandHandle,
      brandName: params.branch.brandName,
      currencyCode: params.branch.currencyCode ?? basketMemory.currencyCode ?? null,
      branchName: params.branch.branchName,
      cityKey: params.branch.cityKey,
      branchKey: params.branch.branchKey,
      orderSource: basketMemory.orderSource,
      lines: nextLines,
    });
  },

  async clearBasket(): Promise<void> {
    basketMemory = EMPTY_BASKET;
    await appStorage.removeItem(BASKET_STORAGE_KEY);
    notifyBasket();
  },
};

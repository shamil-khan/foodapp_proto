import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { OrderLineInput } from '@/api/models.generated';

export interface OfflinePosOrderRecord {
  clientOrderId: string;
  branchId: string;
  brandId: string;
  posTerminalId: string;
  posReceiptNumber: string;
  occurredAt: string;
  orderSource: 'DINE_IN' | 'TAKEAWAY' | 'ONLINE_DELIVERY' | 'POS';
  paymentMethod: 'CASH' | 'COD' | 'CARD_TERMINAL' | 'ONLINE_GATEWAY' | 'LOYALTY_POINTS';
  tipAmount: number;
  totalEstimate: number;
  items: OrderLineInput[];
  syncStatus: 'PENDING' | 'SYNCED' | 'FAILED';
  lastError?: string;
  createdAt: string;
}

export interface CachedMenuSnapshotRecord {
  branchId: string;
  snapshot: Record<string, unknown>;
  updatedAt: string;
}

interface FoodAppPosDbSchema extends DBSchema {
  offline_pos_orders: {
    key: string;
    value: OfflinePosOrderRecord;
    indexes: {
      'by-branch-status': [
        string,
        string,
      ];
    };
  };
  cached_menu_snapshots: {
    key: string;
    value: CachedMenuSnapshotRecord;
  };
}

const DB_VERSION = 1;
const dbCache = new Map<string, Promise<IDBPDatabase<FoodAppPosDbSchema>>>();

/**
 * Resolves a tenant-isolated IndexedDB name (`foodapp-pos-offline-{brandHandle}`)
 * so offline orders and cached menus never collide across brands on shared hardware.
 */
function resolveTenantDbName(brandHandle?: string | null): string {
  const cleanHandle = brandHandle
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  if (cleanHandle) {
    return `foodapp-pos-offline-${cleanHandle}`;
  }
  if (typeof window !== 'undefined') {
    const match = /^pos-([a-z0-9-]+)\./i.exec(window.location.hostname);
    if (match?.[1]) {
      return `foodapp-pos-offline-${match[1].toLowerCase()}`;
    }
  }
  return 'foodapp-pos-offline-default';
}

function getPosDb(brandHandle?: string | null) {
  const dbName = resolveTenantDbName(brandHandle);
  let existing = dbCache.get(dbName);
  if (!existing) {
    existing = openDB<FoodAppPosDbSchema>(dbName, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('offline_pos_orders')) {
          const store = db.createObjectStore('offline_pos_orders', {
            keyPath: 'clientOrderId',
          });
          store.createIndex('by-branch-status', [
            'branchId',
            'syncStatus',
          ]);
        }
        if (!db.objectStoreNames.contains('cached_menu_snapshots')) {
          db.createObjectStore('cached_menu_snapshots', {
            keyPath: 'branchId',
          });
        }
      },
    });
    dbCache.set(dbName, existing);
  }
  return existing;
}

export const posOfflineStore = {
  async enqueueOrder(order: OfflinePosOrderRecord, brandHandle?: string | null): Promise<void> {
    const db = await getPosDb(brandHandle);
    await db.put('offline_pos_orders', order);
  },

  async listOrdersForBranch(
    branchId: string,
    brandHandle?: string | null,
  ): Promise<OfflinePosOrderRecord[]> {
    const db = await getPosDb(brandHandle);
    const all = await db.getAll('offline_pos_orders');
    return all
      .filter((o) => o.branchId === branchId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getPendingOrdersForBranch(
    branchId: string,
    brandHandle?: string | null,
  ): Promise<OfflinePosOrderRecord[]> {
    const db = await getPosDb(brandHandle);
    return db.getAllFromIndex('offline_pos_orders', 'by-branch-status', [
      branchId,
      'PENDING',
    ]);
  },

  async markOrdersSynced(
    clientOrderIds: readonly string[],
    brandHandle?: string | null,
  ): Promise<void> {
    if (clientOrderIds.length === 0) return;
    const db = await getPosDb(brandHandle);
    const tx = db.transaction('offline_pos_orders', 'readwrite');
    for (const id of clientOrderIds) {
      const existing = await tx.store.get(id);
      if (existing) {
        await tx.store.put({
          ...existing,
          syncStatus: 'SYNCED',
          lastError: undefined,
        });
      }
    }
    await tx.done;
  },

  async markOrderFailed(
    clientOrderId: string,
    errorMessage: string,
    brandHandle?: string | null,
  ): Promise<void> {
    const db = await getPosDb(brandHandle);
    const existing = await db.get('offline_pos_orders', clientOrderId);
    if (existing) {
      await db.put('offline_pos_orders', {
        ...existing,
        syncStatus: 'FAILED',
        lastError: errorMessage,
      });
    }
  },

  async resetFailedToPending(branchId: string, brandHandle?: string | null): Promise<void> {
    const db = await getPosDb(brandHandle);
    const failed = await db.getAllFromIndex('offline_pos_orders', 'by-branch-status', [
      branchId,
      'FAILED',
    ]);
    const tx = db.transaction('offline_pos_orders', 'readwrite');
    for (const item of failed) {
      await tx.store.put({
        ...item,
        syncStatus: 'PENDING',
        lastError: undefined,
      });
    }
    await tx.done;
  },

  async saveMenuSnapshot(
    branchId: string,
    snapshot: Record<string, unknown>,
    brandHandle?: string | null,
  ): Promise<void> {
    const db = await getPosDb(brandHandle);
    await db.put('cached_menu_snapshots', {
      branchId,
      snapshot,
      updatedAt: new Date().toISOString(),
    });
  },

  async getMenuSnapshot(
    branchId: string,
    brandHandle?: string | null,
  ): Promise<CachedMenuSnapshotRecord | null> {
    const db = await getPosDb(brandHandle);
    const record = await db.get('cached_menu_snapshots', branchId);
    return record ?? null;
  },
};

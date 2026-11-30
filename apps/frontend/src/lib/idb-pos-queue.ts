import { type DBSchema, openDB } from 'idb';
import type { OrderLineInput } from '@/api/models.generated';

export interface OfflinePosOrderRecord {
  clientOrderId: string;
  branchId: string;
  restaurantId: string;
  posTerminalId: string;
  posReceiptNumber: string;
  occurredAt: string;
  orderSource: 'DINE_IN' | 'TAKEAWAY' | 'ONLINE_DELIVERY' | 'POS';
  paymentMethod: 'CASH' | 'COD' | 'CARD_TERMINAL' | 'ONLINE_GATEWAY' | 'LOYALTY_POINTS';
  tipAmountGbp: number;
  totalEstimateGbp: number;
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

const DB_NAME = 'foodapp-pos-offline-db';
const DB_VERSION = 1;

function getPosDb() {
  return openDB<FoodAppPosDbSchema>(DB_NAME, DB_VERSION, {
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
}

export const posOfflineStore = {
  async enqueueOrder(order: OfflinePosOrderRecord): Promise<void> {
    const db = await getPosDb();
    await db.put('offline_pos_orders', order);
  },

  async listOrdersForBranch(branchId: string): Promise<OfflinePosOrderRecord[]> {
    const db = await getPosDb();
    const all = await db.getAll('offline_pos_orders');
    return all
      .filter((o) => o.branchId === branchId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getPendingOrdersForBranch(branchId: string): Promise<OfflinePosOrderRecord[]> {
    const db = await getPosDb();
    return db.getAllFromIndex('offline_pos_orders', 'by-branch-status', [
      branchId,
      'PENDING',
    ]);
  },

  async markOrdersSynced(clientOrderIds: readonly string[]): Promise<void> {
    if (clientOrderIds.length === 0) return;
    const db = await getPosDb();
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
  async markOrderFailed(clientOrderId: string, errorMessage: string): Promise<void> {
    const db = await getPosDb();
    const existing = await db.get('offline_pos_orders', clientOrderId);
    if (existing) {
      await db.put('offline_pos_orders', {
        ...existing,
        syncStatus: 'FAILED',
        lastError: errorMessage,
      });
    }
  },

  async resetFailedToPending(branchId: string): Promise<void> {
    const db = await getPosDb();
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

  async saveMenuSnapshot(branchId: string, snapshot: Record<string, unknown>): Promise<void> {
    const db = await getPosDb();
    await db.put('cached_menu_snapshots', {
      branchId,
      snapshot,
      updatedAt: new Date().toISOString(),
    });
  },

  async getMenuSnapshot(branchId: string): Promise<CachedMenuSnapshotRecord | null> {
    const db = await getPosDb();
    const record = await db.get('cached_menu_snapshots', branchId);
    return record ?? null;
  },
};

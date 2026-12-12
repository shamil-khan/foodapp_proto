import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { type OfflinePosOrderRecord, posOfflineStore } from '@/lib/idb-pos-queue';
import { logger } from '@/logger';

/**
 * Manages brand-isolated IndexedDB offline order queuing and automatic background sync
 * when network connectivity returns.
 */
export function usePosOfflineSync(branchId: string | undefined) {
  const qc = useQueryClient();
  const brandHandle =
    authStore.getSession()?.brandHandle ?? authStore.getTerminalLock()?.brandHandle;

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [queuedOrders, setQueuedOrders] = useState<OfflinePosOrderRecord[]>([]);

  const refreshQueue = useCallback(async () => {
    if (!branchId) {
      setQueuedOrders([]);
      return;
    }
    const items = await posOfflineStore.listOrdersForBranch(branchId, brandHandle);
    setQueuedOrders(items);
  }, [
    branchId,
    brandHandle,
  ]);

  const flushPending = useCallback(async () => {
    if (!branchId || !navigator.onLine) return;
    const pending = await posOfflineStore.getPendingOrdersForBranch(branchId, brandHandle);
    if (pending.length === 0) return;

    setIsSyncing(true);
    try {
      const { data } = await api.POST('/api/pos/orders/sync', {
        body: {
          orders: pending.map((o) => ({
            clientOrderId: o.clientOrderId,
            posTerminalId: o.posTerminalId,
            posReceiptNumber: o.posReceiptNumber,
            occurredAt: o.occurredAt,
            orderSource: o.orderSource,
            paymentMethod: o.paymentMethod,
            tipAmount: o.tipAmount,
            items: o.items,
          })),
        },
      });

      const syncedIds = pending.map((p) => p.clientOrderId);
      await posOfflineStore.markOrdersSynced(syncedIds, brandHandle);
      logger.info('Synced {count} offline POS orders for branch {branchId}', {
        count: syncedIds.length,
        branchId,
        response: data,
      });

      await qc.invalidateQueries({
        queryKey: [
          '/api/pos/orders',
        ],
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Offline batch sync failed';
      logger.warning('POS offline batch sync deferred: {msg}', {
        msg,
      });
    } finally {
      setIsSyncing(false);
      await refreshQueue();
    }
  }, [
    branchId,
    brandHandle,
    qc,
    refreshQueue,
  ]);

  useEffect(() => {
    void refreshQueue();
  }, [
    refreshQueue,
  ]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void flushPending();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (navigator.onLine) {
      void flushPending();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [
    flushPending,
  ]);

  const pendingCount = queuedOrders.filter((o) => o.syncStatus === 'PENDING').length;

  return {
    isOnline,
    isSyncing,
    queuedOrders,
    pendingCount,
    refreshQueue,
    flushPending,
  };
}

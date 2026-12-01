import { type DBSchema, openDB } from 'idb';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';
import {
  type ActiveUkLocation,
  DEFAULT_UK_LOCATION,
  formatUkLocationLabel,
  resolveNearestUkCityFromCoords,
} from '@/lib/uk-locations';
import { logger } from '@/logger';

export interface CustomerSavedAddressItem {
  readonly id: string;
  readonly label: string;
  readonly recipientName: string;
  readonly city: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly isDefault: boolean;
}

export interface CustomerRecentSearchItem {
  readonly id: string;
  readonly searchType: 'DISH' | 'BRAND' | 'TAG';
  readonly queryText: string;
  readonly city: string | null;
  readonly county: string | null;
  readonly postcodeSector: string | null;
  readonly tag: string | null;
  readonly lastUsedAt: string;
}

export interface CustomerFavoriteRecord {
  readonly id: string;
  readonly targetType: 'BRAND' | 'BRANCH' | 'DISH';
  readonly targetId: string;
  readonly titleSnapshot: string;
  readonly subtitleSnapshot: string | null;
  readonly imageUrlSnapshot: string | null;
  readonly brandHandle: string | null;
  readonly branchId: string | null;
  readonly cityKey: string | null;
  readonly branchKey: string | null;
}

export interface CustomerStateSnapshot {
  readonly activeLocation: ActiveUkLocation;
  readonly addresses: readonly CustomerSavedAddressItem[];
  readonly recentSearches: readonly CustomerRecentSearchItem[];
  readonly favorites: readonly CustomerFavoriteRecord[];
}

interface FoodAppCustomerDbSchema extends DBSchema {
  kv_state: {
    key: string;
    value: {
      key: string;
      payload: unknown;
    };
  };
  addresses: {
    key: string;
    value: CustomerSavedAddressItem;
  };
  recent_searches: {
    key: string;
    value: CustomerRecentSearchItem;
  };
  favorites: {
    key: string;
    value: CustomerFavoriteRecord;
  };
}

const DB_NAME = 'foodapp-customer-db';
const DB_VERSION = 1;
const MAX_RECENT_SEARCHES = 25;

function getCustomerDb() {
  return openDB<FoodAppCustomerDbSchema>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('kv_state')) {
        db.createObjectStore('kv_state', {
          keyPath: 'key',
        });
      }
      if (!db.objectStoreNames.contains('addresses')) {
        db.createObjectStore('addresses', {
          keyPath: 'id',
        });
      }
      if (!db.objectStoreNames.contains('recent_searches')) {
        db.createObjectStore('recent_searches', {
          keyPath: 'id',
        });
      }
      if (!db.objectStoreNames.contains('favorites')) {
        db.createObjectStore('favorites', {
          keyPath: 'id',
        });
      }
    },
  });
}
let memoryState: CustomerStateSnapshot = {
  activeLocation: DEFAULT_UK_LOCATION,
  addresses: [],
  recentSearches: [],
  favorites: [],
};
let initialized = false;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

async function readAllFromIdb(): Promise<CustomerStateSnapshot> {
  const db = await getCustomerDb();
  const [locEntry, addresses, searches, favorites] = await Promise.all([
    db.get('kv_state', 'active_location'),
    db.getAll('addresses'),
    db.getAll('recent_searches'),
    db.getAll('favorites'),
  ]);

  const sortedSearches = [
    ...searches,
  ]
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
    .slice(0, MAX_RECENT_SEARCHES);

  const sortedAddresses = [
    ...addresses,
  ].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

  return {
    activeLocation: (locEntry?.payload as ActiveUkLocation | undefined) ?? DEFAULT_UK_LOCATION,
    addresses: sortedAddresses,
    recentSearches: sortedSearches,
    favorites,
  };
}

async function persistLocationToIdb(loc: ActiveUkLocation): Promise<void> {
  const db = await getCustomerDb();
  await db.put('kv_state', {
    key: 'active_location',
    payload: loc,
  });
  memoryState = {
    ...memoryState,
    activeLocation: loc,
  };
  emitChange();
}

function tryBrowserGps(): Promise<GeolocationPosition | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos),
      () => resolve(null),
      {
        timeout: 3500,
        maximumAge: 300_000,
      },
    );
  });
}

export const customerPreferencesStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  getSnapshot(): CustomerStateSnapshot {
    return memoryState;
  },

  async hydrateAndResolveLocation(): Promise<CustomerStateSnapshot> {
    if (!initialized) {
      initialized = true;
      memoryState = await readAllFromIdb();
      emitChange();
    }

    const session = authStore.getSession();
    if (session?.actorSource === ActorSource.CUSTOMER && navigator.onLine) {
      await this.pullFromServer();
    }

    const current = memoryState.activeLocation;
    if (current.source === 'SAVED_ADDRESS' || current.source === 'USER_CHOSEN') {
      return memoryState;
    }

    const gps = await tryBrowserGps();
    if (gps) {
      const gpsLoc = resolveNearestUkCityFromCoords(gps.coords.latitude, gps.coords.longitude);
      await persistLocationToIdb(gpsLoc);
      return memoryState;
    }

    if (navigator.onLine) {
      try {
        const { data } = await api.GET('/api/geo/ip');
        if (data) {
          await persistLocationToIdb({
            label: formatUkLocationLabel({
              city: data.city,
              postcodeSector: data.postcodeSector,
            }),
            city: data.city,
            county: data.county,
            postcodeSector: data.postcodeSector,
            source: 'IP_FALLBACK',
          });
        }
      } catch {
        // Keep DEFAULT_UK_LOCATION offline fallback
      }
    }

    return memoryState;
  },

  async setActiveLocation(location: ActiveUkLocation): Promise<void> {
    await persistLocationToIdb(location);
  },

  async addAddress(
    input: Omit<CustomerSavedAddressItem, 'id' | 'isDefault'> & {
      readonly isDefault?: boolean;
    },
  ): Promise<void> {
    const db = await getCustomerDb();
    const existing = await db.getAll('addresses');
    const makeDefault = input.isDefault ?? existing.length === 0;
    const tempId = crypto.randomUUID();

    if (makeDefault) {
      for (const addr of existing) {
        if (addr.isDefault) {
          await db.put('addresses', {
            ...addr,
            isDefault: false,
          });
        }
      }
    }

    const record: CustomerSavedAddressItem = {
      id: tempId,
      label: input.label.trim(),
      recipientName: input.recipientName.trim(),
      city: input.city.trim(),
      county: input.county?.trim() || null,
      postcodeSector: input.postcodeSector.trim().toUpperCase(),
      streetAddress: input.streetAddress.trim(),
      isDefault: makeDefault,
    };
    await db.put('addresses', record);
    memoryState = await readAllFromIdb();
    emitChange();

    if (makeDefault) {
      await persistLocationToIdb({
        label: `${record.label} — ${record.city} (${record.postcodeSector})`,
        city: record.city,
        county: record.county,
        postcodeSector: record.postcodeSector,
        source: 'SAVED_ADDRESS',
        addressId: record.id,
      });
    }

    const session = authStore.getSession();
    if (session?.actorSource === ActorSource.CUSTOMER && navigator.onLine) {
      await api.POST('/api/customer/addresses', {
        body: {
          label: record.label,
          recipientName: record.recipientName,
          city: record.city,
          county: record.county,
          postcodeSector: record.postcodeSector,
          streetAddress: record.streetAddress,
          isDefault: record.isDefault,
        },
      });
      await this.pullFromServer();
    }
  },
  async removeAddress(addressId: string): Promise<void> {
    const db = await getCustomerDb();
    await db.delete('addresses', addressId);
    memoryState = await readAllFromIdb();
    emitChange();

    const session = authStore.getSession();
    if (session?.actorSource === ActorSource.CUSTOMER && navigator.onLine) {
      await api.DELETE('/api/customer/addresses/{addressId}', {
        params: {
          path: {
            addressId,
          },
        },
      });
    }
  },

  async recordSearch(input: {
    readonly searchType: 'DISH' | 'BRAND' | 'TAG';
    readonly queryText: string;
    readonly city?: string | null;
    readonly county?: string | null;
    readonly postcodeSector?: string | null;
    readonly tag?: string | null;
  }): Promise<void> {
    const cleanQuery = input.queryText.trim();
    const cleanTag = input.tag?.trim() || null;
    if (!cleanQuery && !cleanTag) return;

    const db = await getCustomerDb();
    const all = await db.getAll('recent_searches');
    const dup = all.find(
      (s) =>
        s.searchType === input.searchType &&
        s.queryText.toLowerCase() === cleanQuery.toLowerCase() &&
        (s.tag ?? '') === (cleanTag ?? ''),
    );

    const record: CustomerRecentSearchItem = {
      id: dup?.id ?? crypto.randomUUID(),
      searchType: input.searchType,
      queryText: cleanQuery || cleanTag || 'Search',
      city: input.city?.trim() || null,
      county: input.county?.trim() || null,
      postcodeSector: input.postcodeSector?.trim().toUpperCase() || null,
      tag: cleanTag,
      lastUsedAt: new Date().toISOString(),
    };
    await db.put('recent_searches', record);

    const refreshed = await db.getAll('recent_searches');
    if (refreshed.length > MAX_RECENT_SEARCHES) {
      const sorted = [
        ...refreshed,
      ].sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
      for (const stale of sorted.slice(MAX_RECENT_SEARCHES)) {
        await db.delete('recent_searches', stale.id);
      }
    }

    memoryState = await readAllFromIdb();
    emitChange();

    const session = authStore.getSession();
    if (session?.actorSource === ActorSource.CUSTOMER && navigator.onLine) {
      await api.POST('/api/customer/saved-searches', {
        body: {
          searchType: record.searchType,
          queryText: record.queryText,
          city: record.city,
          county: record.county,
          postcodeSector: record.postcodeSector,
          tag: record.tag,
        },
      });
    }
  },

  async toggleFavorite(input: Omit<CustomerFavoriteRecord, 'id'>): Promise<boolean> {
    const db = await getCustomerDb();
    const all = await db.getAll('favorites');
    const existing = all.find(
      (f) => f.targetType === input.targetType && f.targetId === input.targetId,
    );

    let nextFavorited = false;
    if (existing) {
      await db.delete('favorites', existing.id);
    } else {
      await db.put('favorites', {
        ...input,
        id: crypto.randomUUID(),
      });
      nextFavorited = true;
    }

    memoryState = await readAllFromIdb();
    emitChange();

    const session = authStore.getSession();
    if (session?.actorSource === ActorSource.CUSTOMER && navigator.onLine) {
      await api.POST('/api/customer/favorites', {
        body: {
          targetType: input.targetType,
          targetId: input.targetId,
          titleSnapshot: input.titleSnapshot,
          subtitleSnapshot: input.subtitleSnapshot,
          imageUrlSnapshot: input.imageUrlSnapshot,
          brandHandle: input.brandHandle,
          branchId: input.branchId,
          cityKey: input.cityKey,
          branchKey: input.branchKey,
        },
      });
    }
    return nextFavorited;
  },

  isFavorited(targetType: 'BRAND' | 'BRANCH' | 'DISH', targetId: string): boolean {
    return memoryState.favorites.some(
      (f) => f.targetType === targetType && f.targetId === targetId,
    );
  },

  async syncGuestOnLogin(): Promise<void> {
    const local = await readAllFromIdb();
    try {
      await api.POST('/api/customer/sync-guest', {
        body: {
          addresses: local.addresses.map((a) => ({
            label: a.label,
            recipientName: a.recipientName,
            city: a.city,
            county: a.county,
            postcodeSector: a.postcodeSector,
            streetAddress: a.streetAddress,
            isDefault: a.isDefault,
          })),
          savedSearches: local.recentSearches.map((s) => ({
            searchType: s.searchType,
            queryText: s.queryText,
            city: s.city,
            county: s.county,
            postcodeSector: s.postcodeSector,
            tag: s.tag,
          })),
          favorites: local.favorites.map((f) => ({
            targetType: f.targetType,
            targetId: f.targetId,
            titleSnapshot: f.titleSnapshot,
            subtitleSnapshot: f.subtitleSnapshot,
            imageUrlSnapshot: f.imageUrlSnapshot,
            brandHandle: f.brandHandle,
            branchId: f.branchId,
            cityKey: f.cityKey,
            branchKey: f.branchKey,
          })),
        },
      });
      await this.pullFromServer();
    } catch (err) {
      logger.warning('Guest preference sync deferred: {msg}', {
        msg: err instanceof Error ? err.message : String(err),
      });
    }
  },

  async pullFromServer(): Promise<void> {
    try {
      const { data } = await api.GET('/api/customer/preferences');
      if (!data) return;
      const snap = data as unknown as {
        addresses?: CustomerSavedAddressItem[];
        savedSearches?: CustomerRecentSearchItem[];
        favorites?: CustomerFavoriteRecord[];
      };
      const db = await getCustomerDb();
      const tx = db.transaction(
        [
          'addresses',
          'recent_searches',
          'favorites',
        ],
        'readwrite',
      );
      await Promise.all([
        tx.objectStore('addresses').clear(),
        tx.objectStore('recent_searches').clear(),
        tx.objectStore('favorites').clear(),
      ]);
      for (const a of snap.addresses ?? []) {
        await tx.objectStore('addresses').put(a);
      }
      for (const s of snap.savedSearches ?? []) {
        await tx.objectStore('recent_searches').put(s);
      }
      for (const f of snap.favorites ?? []) {
        await tx.objectStore('favorites').put(f);
      }
      await tx.done;

      memoryState = await readAllFromIdb();
      const defaultAddr =
        memoryState.addresses.find((a) => a.isDefault) ?? memoryState.addresses[0];
      if (defaultAddr && memoryState.activeLocation.source !== 'USER_CHOSEN') {
        await persistLocationToIdb({
          label: `${defaultAddr.label} — ${defaultAddr.city} (${defaultAddr.postcodeSector})`,
          city: defaultAddr.city,
          county: defaultAddr.county,
          postcodeSector: defaultAddr.postcodeSector,
          source: 'SAVED_ADDRESS',
          addressId: defaultAddr.id,
        });
      } else {
        emitChange();
      }
    } catch {
      // Keep local IndexedDB snapshot if offline
    }
  },
};

import {
  type DehydratedState,
  type InfiniteData,
  type QueryClient,
  dehydrate,
  hydrate,
} from "@tanstack/react-query";

import { isPersistableQueryKey } from "./queryKeys";
import { type AsyncQueryStorage } from "./storage";

export const QUERY_CACHE_STORAGE_KEY = "maroni:tanstack-query-cache:v1";
export const QUERY_CACHE_VERSION = 1;
export const DEFAULT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_PERSIST_THROTTLE_MS = 1000;
export const MAX_PERSISTED_OPERATIONS_PAGES = 2;

const SENSITIVE_FIELD_PATTERNS = [
  "secret",
  "mnemonic",
  "seed",
  "password",
  "passphrase",
  "privatekey",
  "encrypted",
  "nonce",
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "apikey",
  "authorization",
] as const;

const isSensitiveKey = (key: string): boolean => {
  const lower = key.toLowerCase();
  return SENSITIVE_FIELD_PATTERNS.some(pattern => lower.includes(pattern));
};

export const stripSensitiveData = (value: unknown): unknown => {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(stripSensitiveData);
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isSensitiveKey(key)) {
      continue;
    }
    sanitized[key] = stripSensitiveData(entry);
  }
  return sanitized;
};

const isInfiniteOperationsData = (value: unknown): value is InfiniteData<unknown[]> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return (
    Array.isArray(Reflect.get(value, "pages")) && Array.isArray(Reflect.get(value, "pageParams"))
  );
};

const isConfirmedOperation = (entry: unknown): boolean => {
  if (typeof entry !== "object" || entry === null) {
    return true;
  }
  const id: unknown = Reflect.get(entry, "id");
  if (typeof id === "number" && id < 0) {
    return false;
  }
  return true;
};

const getNumericId = (entry: unknown): number | undefined => {
  if (typeof entry !== "object" || entry === null) {
    return undefined;
  }
  const id: unknown = Reflect.get(entry, "id");
  return typeof id === "number" ? id : undefined;
};

const sortPageDescending = (page: unknown[]): unknown[] => {
  page.sort((a, b) => {
    const idA = getNumericId(a);
    const idB = getNumericId(b);
    if (idA === undefined || idB === undefined) {
      return 0;
    }
    return idB - idA;
  });
  return page;
};

const sanitizeQueryData = (queryKey: readonly unknown[], data: unknown): unknown => {
  if (queryKey[0] === "operations" && isInfiniteOperationsData(data)) {
    const cleanedEntries = data.pages.map((page, index) => ({
      page: Array.isArray(page)
        ? sortPageDescending(page.filter(isConfirmedOperation).map(stripSensitiveData))
        : page,
      pageParam: data.pageParams[index],
    }));
    const nonEmptyEntries = cleanedEntries.filter(
      entry => !Array.isArray(entry.page) || entry.page.length > 0
    );
    const keptEntries = (nonEmptyEntries.length > 0 ? nonEmptyEntries : cleanedEntries).slice(
      0,
      MAX_PERSISTED_OPERATIONS_PAGES
    );
    return {
      pages: keptEntries.map(entry => entry.page),
      pageParams: keptEntries.map(entry => entry.pageParam),
    };
  }

  return stripSensitiveData(data);
};

export const sanitizeDehydratedState = (state: DehydratedState): DehydratedState => ({
  mutations: [],
  queries: state.queries
    .filter(
      query =>
        isPersistableQueryKey(query.queryKey) &&
        query.state.status === "success" &&
        query.state.data !== undefined
    )
    .map(query => ({
      ...query,
      state: {
        ...query.state,
        data: sanitizeQueryData(query.queryKey, query.state.data),
      },
    })),
});

type PersistedQueryCacheEnvelope = {
  version: number;
  timestamp: number;
  state: DehydratedState;
};

const isValidEnvelope = (value: unknown): value is PersistedQueryCacheEnvelope => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const state: unknown = Reflect.get(value, "state");
  return (
    typeof Reflect.get(value, "version") === "number" &&
    typeof Reflect.get(value, "timestamp") === "number" &&
    typeof state === "object" &&
    state !== null &&
    Array.isArray(Reflect.get(state, "queries"))
  );
};

const OBSERVERLESS_PERSISTENT_ROOTS = new Set(["tokens", "tokenTransfers"]);

const persistedCacheClearers = new WeakMap<QueryClient, () => Promise<void>>();
const activePersistedCacheResets = new Set<() => Promise<void>>();

export const clearPersistedQueryCache = async (queryClient: QueryClient): Promise<void> => {
  const clearer = persistedCacheClearers.get(queryClient);
  if (clearer) {
    await clearer();
  }
};

export const clearAllPersistedQueryCaches = async (): Promise<void> => {
  const resets = Array.from(activePersistedCacheResets);
  await Promise.all(resets.map(async reset => reset().catch(() => {})));
};

/**
 * Turns the serialized cache into what is stored and back, for example by encrypting it.
 *
 * - `encode` returning null means "write nothing now": whatever is stored stays as it is. Removing
 *   the cache is left to the callers that clear it.
 * - `decode` returning null means the stored value cannot be read: it is removed, as an entry that
 *   does not parse is.
 */
export type QueryCacheCodec = {
  encode: (text: string) => Promise<string | null>;
  decode: (stored: string) => Promise<string | null>;
};

export type AttachQueryPersistenceOptions = {
  storage: AsyncQueryStorage;
  storageKey?: string;
  version?: number;
  maxAgeMs?: number;
  throttleMs?: number;
  onHydrated?: (hydrated: boolean) => void;
  /** Without one, the cache is stored as plain JSON. */
  codec?: QueryCacheCodec;
};

export type QueryPersistenceHandle = {
  hydrate: () => Promise<boolean>;
  persistNow: () => Promise<void>;
  clear: () => Promise<void>;
  unsubscribe: () => void;
};

export const attachQueryPersistence = (
  queryClient: QueryClient,
  options: AttachQueryPersistenceOptions
): QueryPersistenceHandle => {
  const {
    storage,
    storageKey = QUERY_CACHE_STORAGE_KEY,
    version = QUERY_CACHE_VERSION,
    maxAgeMs = DEFAULT_CACHE_MAX_AGE_MS,
    throttleMs = DEFAULT_PERSIST_THROTTLE_MS,
    onHydrated,
    codec,
  } = options;

  let isHydrating = false;
  // Bumped by clear() so a hydration that is still reading storage, or a write that is still
  // being encoded, cannot restore cleared data
  let clearCount = 0;
  // Bumped by every write, so a write still being encoded is dropped once a newer one has started
  let writeCount = 0;
  const lifecycle = { disposed: false };
  const isDisposed = (): boolean => lifecycle.disposed;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelScheduledPersist = () => {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
  };

  const persistNow = async (): Promise<void> => {
    cancelScheduledPersist();
    if (lifecycle.disposed || isHydrating) {
      return;
    }

    writeCount += 1;
    const writeAtStart = writeCount;
    const clearCountAtStart = clearCount;

    const dehydrated = sanitizeDehydratedState(
      dehydrate(queryClient, {
        shouldDehydrateQuery: query =>
          isPersistableQueryKey(query.queryKey) && query.state.status === "success",
      })
    );

    if (dehydrated.queries.length === 0) {
      try {
        await storage.removeItem(storageKey);
      } catch {
        // Ignore storage errors so persistence never breaks the app
      }
      return;
    }

    const envelope: PersistedQueryCacheEnvelope = {
      version,
      timestamp: Date.now(),
      state: dehydrated,
    };

    try {
      const text = JSON.stringify(envelope);
      // Without a codec nothing is awaited here, so nothing can happen in between.
      const stored = codec ? await codec.encode(text) : text;
      if (
        stored === null ||
        isDisposed() ||
        clearCount !== clearCountAtStart ||
        writeCount !== writeAtStart
      ) {
        return;
      }
      await storage.setItem(storageKey, stored);
    } catch {
      // Ignore storage quota, serialization or encoding errors so persistence never breaks the app
    }
  };

  const schedulePersist = () => {
    if (lifecycle.disposed || isHydrating || persistTimer !== null) {
      return;
    }
    persistTimer = setTimeout(() => {
      persistTimer = null;
      void persistNow();
    }, throttleMs);
  };

  const hydrateFromStorage = async (): Promise<boolean> => {
    if (lifecycle.disposed) {
      return false;
    }

    isHydrating = true;
    const clearCountAtStart = clearCount;
    try {
      const stored = await storage.getItem(storageKey);
      if (!stored || isDisposed() || clearCount !== clearCountAtStart) {
        onHydrated?.(false);
        return false;
      }

      const raw = codec ? await codec.decode(stored) : stored;
      if (isDisposed() || clearCount !== clearCountAtStart) {
        onHydrated?.(false);
        return false;
      }
      if (raw === null) {
        await storage.removeItem(storageKey);
        onHydrated?.(false);
        return false;
      }

      const parsed: unknown = JSON.parse(raw);
      if (!isValidEnvelope(parsed)) {
        await storage.removeItem(storageKey);
        onHydrated?.(false);
        return false;
      }

      if (parsed.version !== version || Date.now() - parsed.timestamp > maxAgeMs) {
        await storage.removeItem(storageKey);
        onHydrated?.(false);
        return false;
      }

      const sanitized = sanitizeDehydratedState(parsed.state);
      // Skip any query that already has fresher live data in memory
      const queriesToHydrate = sanitized.queries.filter(dehydratedQuery => {
        const existing = queryClient.getQueryCache().find({
          queryKey: dehydratedQuery.queryKey,
          exact: true,
        });
        if (existing?.state.data === undefined) {
          return true;
        }
        return existing.state.dataUpdatedAt < dehydratedQuery.state.dataUpdatedAt;
      });

      for (const dehydratedQuery of queriesToHydrate) {
        const root = dehydratedQuery.queryKey[0];
        if (typeof root === "string" && OBSERVERLESS_PERSISTENT_ROOTS.has(root)) {
          queryClient.setQueryDefaults(dehydratedQuery.queryKey, { gcTime: Infinity });
        }
      }

      if (queriesToHydrate.length > 0) {
        hydrate(queryClient, {
          mutations: [],
          queries: queriesToHydrate,
        });
      }

      onHydrated?.(queriesToHydrate.length > 0);
      return queriesToHydrate.length > 0;
    } catch {
      await storage.removeItem(storageKey).catch(() => {});
      onHydrated?.(false);
      return false;
    } finally {
      isHydrating = false;
    }
  };

  const clear = async (): Promise<void> => {
    clearCount += 1;
    cancelScheduledPersist();
    await storage.removeItem(storageKey).catch(() => {});
  };

  persistedCacheClearers.set(queryClient, clear);

  const unsubscribeCache = queryClient.getQueryCache().subscribe(event => {
    if (lifecycle.disposed || isHydrating) {
      return;
    }
    const queryKey: unknown = event.query.queryKey;
    if (!Array.isArray(queryKey) || !isPersistableQueryKey(queryKey)) {
      return;
    }
    if (event.type === "updated" && event.query.state.status === "success") {
      schedulePersist();
    } else if (event.type === "removed") {
      schedulePersist();
    }
  });

  const resetAndClear = async (): Promise<void> => {
    unsubscribe();
    queryClient.clear();
    await clear();
  };

  activePersistedCacheResets.add(resetAndClear);

  const unsubscribe = () => {
    lifecycle.disposed = true;
    cancelScheduledPersist();
    unsubscribeCache();
    activePersistedCacheResets.delete(resetAndClear);
    if (persistedCacheClearers.get(queryClient) === clear) {
      persistedCacheClearers.delete(queryClient);
    }
  };

  return {
    hydrate: hydrateFromStorage,
    persistNow,
    clear,
    unsubscribe,
  };
};

export type AsyncQueryStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type IndexedDBStorageOptions = {
  dbName?: string;
  storeName?: string;
};

const DEFAULT_DB_NAME = "maroni-query-cache";
const DEFAULT_STORE_NAME = "cache";
const DB_VERSION = 1;

export const createMemoryQueryStorage = (): AsyncQueryStorage => {
  const map = new Map<string, string>();
  return {
    getItem: async key => Promise.resolve(map.get(key) ?? null),
    setItem: async (key, value) => {
      map.set(key, value);
      return Promise.resolve();
    },
    removeItem: async key => {
      map.delete(key);
      return Promise.resolve();
    },
  };
};

export const createIndexedDBStorage = (options?: IndexedDBStorageOptions): AsyncQueryStorage => {
  const dbName = options?.dbName ?? DEFAULT_DB_NAME;
  const storeName = options?.storeName ?? DEFAULT_STORE_NAME;
  let dbPromise: Promise<IDBDatabase | null> | null = null;

  const openDb = async (): Promise<IDBDatabase | null> => {
    if (typeof indexedDB === "undefined") {
      return Promise.resolve(null);
    }
    if (dbPromise) {
      return dbPromise;
    }

    dbPromise = new Promise<IDBDatabase | null>(resolve => {
      try {
        const request = indexedDB.open(dbName, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };
        request.addEventListener("error", () => {
          dbPromise = null;
          resolve(null);
        });
        request.onblocked = () => {
          dbPromise = null;
          resolve(null);
        };
      } catch {
        dbPromise = null;
        resolve(null);
      }
    });

    return dbPromise;
  };

  return {
    getItem: async key => {
      const db = await openDb();
      if (!db) {
        return null;
      }
      return new Promise<string | null>(resolve => {
        try {
          const tx = db.transaction(storeName, "readonly");
          const store = tx.objectStore(storeName);
          const req = store.get(key);
          req.onsuccess = () => {
            resolve(typeof req.result === "string" ? req.result : null);
          };
          req.addEventListener("error", () => resolve(null));
        } catch {
          resolve(null);
        }
      });
    },

    setItem: async (key, value) => {
      const db = await openDb();
      if (!db) {
        return;
      }
      return new Promise<void>(resolve => {
        try {
          const tx = db.transaction(storeName, "readwrite");
          const store = tx.objectStore(storeName);
          const req = store.put(value, key);
          req.onsuccess = () => resolve();
          req.addEventListener("error", () => resolve());
        } catch {
          resolve();
        }
      });
    },

    removeItem: async key => {
      const db = await openDb();
      if (!db) {
        return;
      }
      return new Promise<void>(resolve => {
        try {
          const tx = db.transaction(storeName, "readwrite");
          // Wait for the commit, not just the request: callers reload the page right after
          // clearing and an uncommitted delete would leave the entry on disk.
          tx.addEventListener("complete", () => resolve());
          // A failed request aborts the transaction, so this also covers request errors
          tx.addEventListener("abort", () => resolve());
          tx.objectStore(storeName).delete(key);
        } catch {
          resolve();
        }
      });
    },
  };
};

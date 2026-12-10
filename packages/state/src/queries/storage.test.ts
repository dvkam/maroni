import { createIndexedDBStorage } from "./storage";

type Listener = () => void;
type TransactionOutcome = "complete" | "abort";

// jsdom has no IndexedDB. This fake opens successfully and leaves every transaction pending
// until the test settles it.
const makeFakeIndexedDB = () => {
  const transactions: { settle: (outcome: TransactionOutcome) => void }[] = [];

  const db = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const listeners = new Map<string, Listener[]>();
      transactions.push({
        settle: outcome => listeners.get(outcome)?.forEach(listener => listener()),
      });
      return {
        addEventListener: (type: string, listener: Listener) => {
          listeners.set(type, [...(listeners.get(type) ?? []), listener]);
        },
        objectStore: () => ({ delete: vi.fn() }),
      };
    },
  };

  const open = () => {
    const request: { result: typeof db; onsuccess?: Listener; addEventListener: Listener } = {
      result: db,
      addEventListener: () => {},
    };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  };

  return { factory: { open }, transactions };
};

describe("createIndexedDBStorage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["complete", "abort"] as const)(
    "settles removeItem only when the delete transaction ends (%s)",
    async outcome => {
      const { factory, transactions } = makeFakeIndexedDB();
      vi.stubGlobal("indexedDB", factory);
      const onRemoved = vi.fn();

      const removal = createIndexedDBStorage().removeItem("key").then(onRemoved);
      await vi.waitFor(() => expect(transactions).toHaveLength(1));
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
      expect(onRemoved).not.toHaveBeenCalled();

      transactions[0]?.settle(outcome);
      await removal;
      expect(onRemoved).toHaveBeenCalledTimes(1);
    }
  );
});

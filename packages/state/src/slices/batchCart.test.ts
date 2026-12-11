import {
  type Operation,
  makeAccountOperations,
  mockDelegationOperation,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockNftOperation,
  mockTezOperation,
} from "@maroni/core";
import { DefaultNetworks, MAINNET } from "@maroni/tezos";

import { type BatchTemplate, batchTemplatesActions } from "./batchTemplates";
import { batchesActions } from "./batches";
import {
  summarizeBatchCart,
  useBatchTemplates,
  useLoadTemplateIntoBatch,
  useSaveBatchTemplate,
} from "../hooks/batches";
import { networksActions } from "./networks";
import { WEB_ROOT_KEY } from "../persistence/webLayout";
import { type MaroniStore, initializePersistence, makePersistedStore, makeStore } from "../store";
import { act, renderHook } from "../testUtils";

const network = MAINNET;
const owner = mockImplicitAccount(0);
const pkh = owner.address.pkh;
const items = [mockTezOperation(1), mockTezOperation(2), mockTezOperation(3)];

const batchOf = (store: MaroniStore) => store.getState().batches[network.name]?.[0]?.operations;

const storeWithBatch = () => {
  const store = makeStore();
  store.dispatch(
    batchesActions.add({ operations: makeAccountOperations(owner, owner, items), network })
  );
  return store;
};

describe("editing a batch", () => {
  it("moves an item to another position, up or down", () => {
    const store = storeWithBatch();

    store.dispatch(batchesActions.reorderItem({ pkh, network, from: 0, to: 2 }));
    expect(batchOf(store)).toEqual([items[1], items[2], items[0]]);

    store.dispatch(batchesActions.reorderItem({ pkh, network, from: 2, to: 1 }));
    expect(batchOf(store)).toEqual([items[1], items[0], items[2]]);
  });

  it("replaces one item and leaves the others as they are", () => {
    const store = storeWithBatch();
    const edited: Operation = { ...mockTezOperation(1), amount: "42" };

    store.dispatch(batchesActions.updateItem({ pkh, network, index: 1, operation: edited }));

    expect(batchOf(store)).toEqual([items[0], edited, items[2]]);
  });

  it("puts a copy of an item right after it", () => {
    const store = storeWithBatch();

    store.dispatch(batchesActions.duplicateItem({ pkh, network, index: 0 }));

    expect(batchOf(store)).toEqual([items[0], items[0], items[1], items[2]]);
    expect(summarizeBatchCart(store.getState().batches[network.name] ?? [])).toEqual({
      batchCount: 1,
      operationCount: 4,
    });
  });

  it("changes nothing for a position or an account that is not there", () => {
    const store = storeWithBatch();
    const before = store.getState().batches;
    const stranger = mockImplicitAccount(5).address.pkh;

    store.dispatch(batchesActions.reorderItem({ pkh, network, from: 0, to: 3 }));
    store.dispatch(batchesActions.reorderItem({ pkh, network, from: 7, to: 0 }));
    store.dispatch(batchesActions.reorderItem({ pkh, network, from: 1, to: -1 }));
    store.dispatch(batchesActions.updateItem({ pkh, network, index: 3, operation: items[0]! }));
    store.dispatch(batchesActions.duplicateItem({ pkh, network, index: 9 }));
    store.dispatch(batchesActions.duplicateItem({ pkh: stranger, network, index: 0 }));

    // The very same object: nothing is saved or re-rendered for a change that did not happen.
    expect(store.getState().batches).toBe(before);
  });
});

describe("batch templates", () => {
  const template: BatchTemplate = {
    id: "payroll",
    name: "Payroll",
    createdAt: "2026-01-01T10:00:00.000Z",
    operations: [mockTezOperation(1), mockNftOperation(2), mockDelegationOperation(3)],
  };

  it("keeps templates per network, replaces one saved again under its id, and deletes", () => {
    const store = makeStore();
    const [first, second] = DefaultNetworks;

    store.dispatch(batchTemplatesActions.saveTemplate({ template, network: first! }));
    store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { ...template, name: "Payroll, March" },
        network: first!,
      })
    );
    store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { ...template, id: "other" },
        network: second!,
      })
    );

    expect(store.getState().batchTemplates[first!.name]).toEqual([
      { ...template, name: "Payroll, March" },
    ]);
    expect(store.getState().batchTemplates[second!.name]).toHaveLength(1);

    store.dispatch(batchTemplatesActions.deleteTemplate({ id: "payroll", network: first! }));
    expect(store.getState().batchTemplates[first!.name]).toEqual([]);
    // Removing accounts does not touch templates, and they survive in the other network.
    store.dispatch(batchesActions.removeByAccounts([pkh]));
    expect(store.getState().batchTemplates[second!.name]).toHaveLength(1);
  });

  it("saves a batch under a name and loads it into another account's batch as that account's", () => {
    const store = storeWithBatch();
    store.dispatch(networksActions.setCurrent(network));
    const other = mockMnemonicAccount(4);
    const hooks = renderHook(
      () => ({
        templates: useBatchTemplates(),
        save: useSaveBatchTemplate(),
        load: useLoadTemplateIntoBatch(),
      }),
      { store }
    );

    expect(() => hooks.result.current.save("   ", template.operations)).toThrow(
      "A template needs a name."
    );
    let saved: BatchTemplate | undefined;
    act(() => {
      saved = hooks.result.current.save("  Payroll ", template.operations);
    });
    expect(hooks.result.current.templates).toEqual([
      { ...template, id: saved?.id, createdAt: saved?.createdAt },
    ]);

    act(() => {
      hooks.result.current.load(saved!.id, other, other);
    });

    const loaded = store
      .getState()
      .batches[network.name]?.find(batch => batch.sender.address.pkh === other.address.pkh);
    // The token transfer and the delegation were saved with another sender. They now name this one.
    expect(loaded?.operations).toEqual([
      mockTezOperation(1),
      { ...mockNftOperation(2), sender: other.address },
      { ...mockDelegationOperation(3), sender: other.address },
    ]);
    expect(() => hooks.result.current.load("gone", other, other)).toThrow(
      "This template no longer exists."
    );
  });

  it("is stored with the rest of the state, encrypted on the web, and read back", async () => {
    const nonce = "a".repeat(64);
    const entries = new Map<string, string>();
    const storage = {
      getItem: async (key: string) => Promise.resolve(entries.get(key) ?? null),
      setItem: async (key: string, value: string) => {
        entries.set(key, value);
        return Promise.resolve();
      },
      removeItem: async (key: string) => {
        entries.delete(key);
        return Promise.resolve();
      },
    };
    const start = async () => {
      const store = makePersistedStore(storage);
      const { persistor } = initializePersistence(store, nonce, storage);
      await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
      return { store, persistor };
    };

    const first = await start();
    first.store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    await first.persistor.flush();
    first.persistor.pause();

    const stored = entries.get(WEB_ROOT_KEY) ?? "";
    expect(stored).toContain("batchTemplates");
    expect(stored).not.toContain("Payroll");

    const second = await start();
    second.persistor.pause();
    expect(second.store.getState().batchTemplates[network.name]).toEqual([template]);
  });
});

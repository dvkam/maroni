import {
  type Operation,
  makeAccountOperations,
  mockContractCall,
  mockContractOrigination,
  mockDelegationOperation,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
  mockNftOperation,
  mockStakeOperation,
  mockTezOperation,
} from "@maroni/core";
import {
  DefaultNetworks,
  MAINNET,
  mockImplicitAddress,
  mockSmartRollupAddress,
} from "@maroni/tezos";

import {
  type BatchTemplate,
  batchTemplatesActions,
  batchTemplatesInitialState,
} from "./batchTemplates";
import { makeQueryClient, queryKeys } from "../queries";
import { loadTemplateIntoBatch } from "../thunks/loadTemplateIntoBatch";

import { batchesActions } from "./batches";
import { contactsActions } from "./contacts";
import {
  summarizeBatchCart,
  useBatchTemplates,
  useDuplicateBatchItem,
  useLoadTemplateIntoBatch,
  useReorderBatchItem,
  useSaveBatchTemplate,
  useUpdateBatchItem,
} from "../hooks/batches";
import { networksActions } from "./networks";
import { VERSION } from "../migrations";
import { type KeyValueStorage } from "../persistence/persistor";
import { WEB_ROOT_KEY } from "../persistence/webLayout";
import {
  type MaroniStore,
  initializePersistence,
  makePersistedStore,
  makeStore,
  persistStore,
} from "../store";
import { act, renderHook } from "../testUtils";

const network = MAINNET;
const owner = mockImplicitAccount(0);
const pkh = owner.address.pkh;
const items = [mockTezOperation(1), mockTezOperation(2), mockTezOperation(3)];
const nonce = "a".repeat(64);
const contact = { name: "Alice", pkh: mockImplicitAddress(7).pkh, network: network.name };

const batchOf = (store: MaroniStore) => store.getState().batches[network.name]?.[0]?.operations;

const storeWithBatch = (operations: Operation[] = items) => {
  const store = makeStore();
  store.dispatch(networksActions.setCurrent(network));
  store.dispatch(
    batchesActions.add({ operations: makeAccountOperations(owner, owner, operations), network })
  );
  return store;
};

const makeStorage = (entries: Map<string, string>): KeyValueStorage => ({
  getItem: async key => Promise.resolve(entries.get(key) ?? null),
  setItem: async (key, value) => {
    entries.set(key, value);
    return Promise.resolve();
  },
  removeItem: async key => {
    entries.delete(key);
    return Promise.resolve();
  },
});

// Desktop and mobile: plain JSON under `persist:*`.
const startPlain = async (entries: Map<string, string>) => {
  const store = makePersistedStore(makeStorage(entries));
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

// Web: every field encrypted with the session nonce.
const startWeb = async (entries: Map<string, string>) => {
  const store = makeStore();
  const { persistor } = initializePersistence(store, nonce, makeStorage(entries));
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  return { store, persistor };
};

// A root record as the plain layout writes it: each slice serialized on its own.
const plainRoot = (slices: Record<string, unknown>) =>
  JSON.stringify({
    ...Object.fromEntries(
      Object.entries(slices).map(([slice, value]) => [slice, JSON.stringify(value)])
    ),
    _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
  });

const parseRecord = (text: string | undefined): Record<string, unknown> => {
  const record: unknown = JSON.parse(text ?? "{}");
  return typeof record === "object" && record !== null ? { ...record } : {};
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

  it.each([
    ["not a number", Number.NaN],
    ["a fraction", 1.5],
    ["infinite", Number.POSITIVE_INFINITY],
    ["negative", -1],
  ])("changes nothing for a position that is %s", (_name, position) => {
    const store = storeWithBatch();
    const before = store.getState().batches;
    const { result } = renderHook(
      () => ({
        reorder: useReorderBatchItem(),
        update: useUpdateBatchItem(),
        duplicate: useDuplicateBatchItem(),
      }),
      { store }
    );

    act(() => {
      result.current.reorder(owner, 0, position);
      result.current.reorder(owner, position, 0);
      result.current.update(owner, position, { ...mockTezOperation(1), amount: "42" });
      result.current.duplicate(owner, position);
    });

    expect(store.getState().batches).toBe(before);
    expect(batchOf(store)).toEqual(items);
  });

  it("keeps every edited item the batch account's own", () => {
    const ownTransfer = { ...mockNftOperation(1), sender: owner.address };
    const ownDelegation = { ...mockDelegationOperation(1), sender: owner.address };
    const store = storeWithBatch([ownTransfer, ownDelegation]);
    const before = store.getState().batches;
    const elsewhere = mockImplicitAddress(5);
    const { result } = renderHook(() => useUpdateBatchItem(), { store });

    act(() => {
      // Would move another account's tokens under this account's signature.
      result.current(owner, 0, { ...ownTransfer, sender: elsewhere });
      result.current(owner, 1, { ...ownDelegation, sender: elsewhere });
      result.current(owner, 1, { ...mockStakeOperation(1), sender: elsewhere });
    });
    expect(store.getState().batches).toBe(before);

    const edited = { ...ownTransfer, amount: "42" };
    act(() => {
      result.current(owner, 0, edited);
      // An operation that names no sender is always the batch account's.
      result.current(owner, 1, mockTezOperation(9));
    });
    expect(batchOf(store)).toEqual([edited, mockTezOperation(9)]);
  });
});

describe("batch templates", () => {
  const template: BatchTemplate = {
    id: "payroll",
    name: "Payroll",
    createdAt: "2026-01-01T10:00:00.000Z",
    operations: [mockTezOperation(1), mockNftOperation(2), mockDelegationOperation(3)],
  };

  const nft = mockNftOperation(2);
  const queryClientWithNft = () => {
    const queryClient = makeQueryClient();
    queryClient.setQueryData(queryKeys.tokens(network), {
      [nft.contract.pkh]: {
        [nft.tokenId]: {
          type: "nft",
          id: 2,
          contract: nft.contract.pkh,
          tokenId: nft.tokenId,
          metadata: {},
          displayUri: "",
          totalSupply: "1",
        },
      },
    });
    return queryClient;
  };

  it.each([undefined, {}, { decimals: "" }, { decimals: "1.5" }, { decimals: "100" }])(
    "refuses a token template with unusable precision %j without changing the batch",
    metadata => {
      const store = storeWithBatch();
      store.dispatch(
        batchTemplatesActions.saveTemplate({
          template: { ...template, operations: [mockTezOperation(1), nft] },
          network,
        })
      );
      const before = store.getState().batches;
      expect(() =>
        store.dispatch(
          loadTemplateIntoBatch({
            id: template.id,
            sender: owner,
            signer: owner,
            network,
            getToken: () => ({
              type: "fa2",
              contract: nft.contract.pkh,
              tokenId: nft.tokenId,
              metadata,
            }),
          })
        )
      ).toThrow(
        "Maroni could not verify the token amount. Try again after the token details load."
      );
      expect(store.getState().batches).toBe(before);
    }
  );

  it("refuses an unknown token template without changing the batch", () => {
    const store = storeWithBatch();
    store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    const before = store.getState().batches;
    expect(() =>
      store.dispatch(
        loadTemplateIntoBatch({
          id: template.id,
          sender: owner,
          signer: owner,
          network,
          getToken: () => undefined,
        })
      )
    ).toThrow("Maroni could not verify the token amount");
    expect(store.getState().batches).toBe(before);
  });

  it.each(["0", "6", "18"])("keeps template base units with %s declared decimals", decimals => {
    const store = makeStore();
    const transfer = { ...nft, amount: "123456789012345678901234567890" };
    store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { ...template, operations: [transfer] },
        network,
      })
    );
    store.dispatch(
      loadTemplateIntoBatch({
        id: template.id,
        sender: owner,
        signer: owner,
        network,
        getToken: () => ({
          type: "fa2",
          contract: nft.contract.pkh,
          tokenId: nft.tokenId,
          metadata: { decimals },
        }),
      })
    );
    expect(batchOf(store)).toEqual([{ ...transfer, sender: owner.address }]);
  });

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

  it("does not store a template without operations, new or in place of a saved one", () => {
    const store = makeStore();
    store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    const before = store.getState().batchTemplates;

    store.dispatch(
      batchTemplatesActions.saveTemplate({ template: { ...template, operations: [] }, network })
    );
    store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { ...template, id: "empty", operations: [] },
        network,
      })
    );

    expect(store.getState().batchTemplates).toBe(before);
    expect(store.getState().batchTemplates[network.name]).toEqual([template]);
  });

  it("saves a batch under a name and loads it into another account's batch as that account's", () => {
    const store = storeWithBatch();
    const other = mockMnemonicAccount(4);
    const hooks = renderHook(
      () => ({
        templates: useBatchTemplates(),
        save: useSaveBatchTemplate(),
        load: useLoadTemplateIntoBatch(),
      }),
      { store, queryClient: queryClientWithNft() }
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

  it("loads transfers and delegations into a multisig batch as the multisig's", () => {
    const store = makeStore();
    store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    const multisig = mockMultisigAccount(0);
    const { result } = renderHook(() => useLoadTemplateIntoBatch(), {
      store,
      queryClient: queryClientWithNft(),
    });

    act(() => {
      result.current(template.id, multisig, owner);
    });

    expect(store.getState().batches[network.name]).toEqual([
      makeAccountOperations(multisig, owner, [
        mockTezOperation(1),
        { ...mockNftOperation(2), sender: multisig.address },
        { ...mockDelegationOperation(3), sender: multisig.address },
      ]),
    ]);
  });

  it.each([
    ["a stake", mockStakeOperation(1)],
    [
      "a transfer to a smart rollup",
      { ...mockTezOperation(1), recipient: mockSmartRollupAddress(0) },
    ],
  ])("refuses to load %s into a multisig batch and adds nothing", (_name, operation) => {
    const store = storeWithBatch();
    store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { ...template, operations: [mockTezOperation(1), operation] },
        network,
      })
    );
    const before = store.getState().batches;
    const { result } = renderHook(() => useLoadTemplateIntoBatch(), { store });

    expect(() => result.current(template.id, mockMultisigAccount(0), owner)).toThrow(
      "A multisig account cannot propose some of the operations in this template. Load it into a regular account instead."
    );
    expect(store.getState().batches).toBe(before);

    // A regular account can hold it.
    act(() => {
      result.current(template.id, owner, owner);
    });
    expect(batchOf(store)).toHaveLength(items.length + 2);
  });

  it.each([
    ["a contract call", mockContractCall(1)],
    ["a contract origination", mockContractOrigination(1)],
  ])("refuses to load a template with %s and adds nothing", (_name, operation) => {
    const store = storeWithBatch();
    store.dispatch(
      batchTemplatesActions.saveTemplate({
        template: { ...template, operations: [mockTezOperation(1), operation] },
        network,
      })
    );
    const before = store.getState().batches;
    const { result } = renderHook(() => useLoadTemplateIntoBatch(), { store });

    for (const sender of [owner, mockMnemonicAccount(4)]) {
      expect(() => result.current(template.id, sender, sender)).toThrow(
        "This template has a contract call or a contract origination, which a batch cannot hold yet. Save a template without them and load that one."
      );
    }
    expect(() => result.current(template.id, mockMultisigAccount(0), owner)).toThrow(
      "This template has a contract call or a contract origination"
    );
    expect(store.getState().batches).toBe(before);
  });

  it("refuses to load a stored template without operations and adds nothing", async () => {
    const empty: BatchTemplate = { ...template, id: "empty", operations: [] };
    const entries = new Map([
      ["persist:root", plainRoot({ batchTemplates: { [network.name]: [empty] } })],
    ]);
    const { store, persistor } = await startPlain(entries);
    persistor.pause();
    const before = store.getState().batches;
    const { result } = renderHook(() => useLoadTemplateIntoBatch(), { store });

    expect(() => result.current("empty", owner, owner)).toThrow(
      "This template has nothing in it. Delete it and save a new one from a batch."
    );
    expect(store.getState().batches).toBe(before);
  });

  it("is emptied by the wallet reset", () => {
    const store = makeStore();
    store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));

    store.dispatch({ type: "RESET_ALL" });

    expect(store.getState().batchTemplates).toEqual(batchTemplatesInitialState);
  });

  it("is stored with the rest of the state on desktop and mobile, and read back", async () => {
    const entries = new Map<string, string>();
    const first = await startPlain(entries);
    first.store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    await first.persistor.flush();
    first.persistor.pause();

    expect(parseRecord(entries.get("persist:root"))).toHaveProperty("batchTemplates");

    const second = await startPlain(entries);
    second.persistor.pause();
    expect(second.persistor.getState().failed).toBe(false);
    expect(second.store.getState().batchTemplates[network.name]).toEqual([template]);
  });

  it("starts without templates from a desktop or mobile record saved before there were any", async () => {
    const entries = new Map([
      ["persist:root", plainRoot({ contacts: { [contact.pkh]: contact } })],
    ]);

    const { store, persistor } = await startPlain(entries);
    persistor.pause();

    expect(persistor.getState().failed).toBe(false);
    expect(store.getState().contacts).toEqual({ [contact.pkh]: contact });
    expect(store.getState().batchTemplates).toEqual(batchTemplatesInitialState);
  });

  it("is stored with the rest of the state, encrypted on the web, and read back", async () => {
    const entries = new Map<string, string>();
    const first = await startWeb(entries);
    first.store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    await first.persistor.flush();
    first.persistor.pause();

    const stored = entries.get(WEB_ROOT_KEY) ?? "";
    expect(stored).toContain("batchTemplates");
    expect(stored).not.toContain("Payroll");

    const second = await startWeb(entries);
    second.persistor.pause();
    expect(second.store.getState().batchTemplates[network.name]).toEqual([template]);
  });

  it("starts without templates from a web record saved before there were any", async () => {
    const entries = new Map<string, string>();
    const first = await startWeb(entries);
    first.store.dispatch(contactsActions.upsert(contact));
    first.store.dispatch(batchTemplatesActions.saveTemplate({ template, network }));
    await first.persistor.flush();
    first.persistor.pause();
    // The same record as a client without templates would have written it.
    const withoutTemplates = Object.entries(parseRecord(entries.get(WEB_ROOT_KEY))).filter(
      ([field]) => field !== "batchTemplates"
    );
    expect(withoutTemplates.map(([field]) => field)).toContain("contacts");
    entries.set(WEB_ROOT_KEY, JSON.stringify(Object.fromEntries(withoutTemplates)));

    const second = await startWeb(entries);
    second.persistor.pause();

    expect(second.persistor.getState().failed).toBe(false);
    expect(second.store.getState().contacts).toEqual({ [contact.pkh]: contact });
    expect(second.store.getState().batchTemplates).toEqual(batchTemplatesInitialState);
  });
});

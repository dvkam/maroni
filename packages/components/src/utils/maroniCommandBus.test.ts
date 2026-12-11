import { type CommandMeta, type CommandResult } from "@maroni/core";

import {
  type MaroniApi,
  type MaroniCommandBusBinding,
  type MaroniStateListener,
  type MaroniStateSnapshot,
  attachMaroniCommandBus,
  installMaroniUi,
} from "./maroniUi";

const isMaroniApi = (value: unknown): value is MaroniApi =>
  typeof value === "object" && value !== null && "dispatch" in value && "commands" in value;

const getApi = (): MaroniApi => {
  const api: unknown = Reflect.get(window, "maroniApi");
  if (!isMaroniApi(api)) {
    throw new Error("window.maroniApi is not installed.");
  }
  return api;
};

const snapshot = (fields: Partial<MaroniStateSnapshot> = {}): MaroniStateSnapshot => ({
  network: "mainnet",
  isReadOnlyNetwork: false,
  isOnboarded: true,
  accountCount: 2,
  batchCount: 1,
  vaultLocked: false,
  activeModal: null,
  ...fields,
});

const commands: CommandMeta[] = [
  { id: "onboarding.openImport", description: "Open the import dialog", sensitivity: "public" },
  { id: "batch.add", description: "Add a transfer to the batch", sensitivity: "sensitive" },
];

// A stand-in for an app: a command registry and a state the test can change.
const makeBinding = (initial = snapshot()) => {
  let current = initial;
  const listeners = new Set<MaroniStateListener>();
  const dispatchExternal = vi.fn(
    async (id: string, input?: unknown): Promise<CommandResult<unknown>> =>
      Promise.resolve({ ok: true, data: { id, input } })
  );
  const binding: MaroniCommandBusBinding = {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the stand-in answers every command with the same shape, which the generic signature cannot express
    registry: { list: () => commands, dispatchExternal: dispatchExternal as never },
    getSnapshot: () => current,
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    binding,
    dispatchExternal,
    listenerCount: () => listeners.size,
    change: (next: MaroniStateSnapshot) => {
      current = next;
      listeners.forEach(listener => {
        listener(next);
      });
    },
  };
};

beforeAll(() => {
  // One argument, as the embed calls it: no app, no store.
  installMaroniUi(window);
});

describe("window.maroniApi without an app attached", () => {
  it("offers no commands and reports an empty, locked state", async () => {
    const api = getApi();

    expect(api.commands()).toEqual([]);
    expect(api.state()).toEqual({
      network: "",
      isReadOnlyNetwork: false,
      isOnboarded: false,
      accountCount: 0,
      batchCount: 0,
      vaultLocked: true,
      activeModal: null,
    });
    await expect(api.dispatch("batch.add", {})).resolves.toEqual({
      ok: false,
      code: "UNKNOWN_COMMAND",
      message: 'There is no command "batch.add".',
    });
  });
});

describe("window.maroniApi with an app attached", () => {
  it("lists the app's commands and passes a dispatch to its registry as an outside call", async () => {
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    const api = getApi();

    expect(api.commands()).toEqual(commands);
    expect(Object.isFrozen(api.commands()[0])).toBe(true);
    await expect(api.dispatch("batch.add", { to: "tz1Alice", amount: 5 })).resolves.toEqual({
      ok: true,
      data: { id: "batch.add", input: { to: "tz1Alice", amount: 5 } },
    });
    expect(app.dispatchExternal).toHaveBeenCalledExactlyOnceWith("batch.add", {
      to: "tz1Alice",
      amount: 5,
    });

    detach();
    expect(api.commands()).toEqual([]);
  });

  it("reports only the seven agreed fields of the state, whatever else the app's object holds", () => {
    const leaky = {
      ...snapshot({ activeModal: "import-wallet" }),
      currentAccountPkh: "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h",
      seedPhrases: { fingerprint: "secret words" },
      secretKeys: { tz1: "edsk..." },
      password: "hunter2",
    };
    const detach = attachMaroniCommandBus(window, makeBinding(leaky).binding);

    const state = getApi().state();

    expect(Object.keys(state).toSorted()).toEqual([
      "accountCount",
      "activeModal",
      "batchCount",
      "isOnboarded",
      "isReadOnlyNetwork",
      "network",
      "vaultLocked",
    ]);
    expect(state.activeModal).toBe("import-wallet");
    expect(Object.isFrozen(state)).toBe(true);
    expect(JSON.stringify(state)).not.toMatch(/tz1gUNyn|secret words|edsk|hunter2/);
    detach();
  });

  it("keeps a listener that subscribed before the app attached, and across a re-attach", () => {
    const api = getApi();
    const listener = vi.fn<MaroniStateListener>();
    const unsubscribe = api.subscribe(listener);

    const first = makeBinding();
    const detachFirst = attachMaroniCommandBus(window, first.binding);
    const withSecret = { ...snapshot({ accountCount: 3 }), password: "hunter2" };
    first.change(withSecret);
    // Listeners get the same seven fields as `state()`, not the app's object.
    expect(listener).toHaveBeenCalledExactlyOnceWith(snapshot({ accountCount: 3 }));

    const second = makeBinding();
    const detachSecond = attachMaroniCommandBus(window, second.binding);
    // The first app is no longer listened to, and its late detach does not undo the second.
    expect(first.listenerCount()).toBe(0);
    detachFirst();
    second.change(snapshot({ batchCount: 4 }));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(snapshot({ batchCount: 4 }));

    unsubscribe();
    second.change(snapshot({ batchCount: 5 }));
    expect(listener).toHaveBeenCalledTimes(2);

    detachSecond();
    expect(second.listenerCount()).toBe(0);
  });

  it("can be attached while installing", () => {
    const app = makeBinding(snapshot({ network: "shadownet" }));

    // The API object already exists and stays the same one; only the app behind it changes.
    const before = getApi();
    installMaroniUi(window, app.binding);

    expect(getApi()).toBe(before);
    expect(getApi().state().network).toBe("shadownet");
  });
});

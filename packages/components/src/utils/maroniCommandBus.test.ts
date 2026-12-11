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

// The API as a script in the page sees it: any argument goes. A method's parameters are compared
// both ways, so the typed API fits here.
type UntypedApi = {
  dispatch(id: unknown, input?: unknown): Promise<unknown>;
  subscribe(listener: unknown): () => void;
};
const untyped = (api: MaroniApi): UntypedApi => api;

const doNothing = (): void => undefined;

const throwingListener = () => {
  throw new Error("listener failed");
};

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

    // `installMaroniUi` hands back no detach function; attaching the same binding again returns
    // one, which disconnects it before the next test.
    attachMaroniCommandBus(window, app.binding)();
    expect(app.listenerCount()).toBe(0);
    expect(getApi().state().network).toBe("");
  });

  it("reports every state field as a primitive of its declared type", () => {
    const odd = {
      network: 42,
      isReadOnlyNetwork: "yes",
      isOnboarded: 0,
      accountCount: "3",
      batchCount: { valueOf: () => 9 },
      vaultLocked: 1,
      activeModal: { id: "import-wallet" },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an app whose state does not hold the declared types
    const app = makeBinding(odd as unknown as MaroniStateSnapshot);
    const detach = attachMaroniCommandBus(window, app.binding);
    const listener = vi.fn<MaroniStateListener>();
    const unsubscribe = getApi().subscribe(listener);

    const expected = {
      network: "42",
      isReadOnlyNetwork: true,
      isOnboarded: false,
      accountCount: 3,
      // An object is not converted: that would run its own code.
      batchCount: 0,
      vaultLocked: true,
      activeModal: null,
    };
    expect(getApi().state()).toEqual(expected);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
    app.change({
      ...odd,
      network: { toString: () => "mainnet" },
    } as unknown as MaroniStateSnapshot);
    expect(listener).toHaveBeenCalledExactlyOnceWith({ ...expected, network: "" });

    unsubscribe();
    detach();
  });
});

describe("window.maroniApi.subscribe", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not keep something that is not a function, and returns an unsubscribe that does nothing", () => {
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);

    for (const value of [42, "listener", null, undefined, { call: () => undefined }]) {
      const unsubscribe = untyped(getApi()).subscribe(value);
      expect(unsubscribe).toBeTypeOf("function");
      expect(() => {
        app.change(snapshot({ batchCount: 2 }));
      }).not.toThrow();
      expect(unsubscribe).not.toThrow();
    }
    detach();
  });

  it("keeps a throwing listener out of the app and the other listeners, and reports its error in the page", () => {
    vi.useFakeTimers();
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    const before = vi.fn<MaroniStateListener>();
    const after = vi.fn<MaroniStateListener>();
    const unsubscribers = [before, throwingListener, after].map(listener =>
      getApi().subscribe(listener)
    );

    expect(() => {
      app.change(snapshot({ batchCount: 2 }));
    }).not.toThrow();
    expect(before).toHaveBeenCalledOnce();
    expect(after).toHaveBeenCalledOnce();
    // The error is thrown again from a timer, outside the app's store update.
    expect(() => {
      vi.runOnlyPendingTimers();
    }).toThrow("listener failed");

    unsubscribers.forEach(unsubscribe => {
      unsubscribe();
    });
    detach();
  });

  it("calls the listeners present when the state changed, once each", () => {
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    const api = getApi();
    const added: MaroniStateListener[] = [];
    const unsubscribers: (() => void)[] = [];
    const late = vi.fn<MaroniStateListener>();
    let unsubscribeLate: () => void = doNothing;
    // Subscribes a new listener every time it is called, and removes the one after it.
    const growing = vi.fn<MaroniStateListener>(() => {
      const listener = vi.fn<MaroniStateListener>();
      added.push(listener);
      unsubscribers.push(api.subscribe(listener));
      unsubscribeLate();
    });
    unsubscribers.push(api.subscribe(growing));
    unsubscribeLate = api.subscribe(late);

    app.change(snapshot({ batchCount: 2 }));

    expect(growing).toHaveBeenCalledOnce();
    expect(added).toHaveLength(1);
    expect(added[0]).not.toHaveBeenCalled();
    expect(late).not.toHaveBeenCalled();

    // A listener added during one change hears the next.
    app.change(snapshot({ batchCount: 3 }));
    expect(added[0]).toHaveBeenCalledExactlyOnceWith(snapshot({ batchCount: 3 }));

    unsubscribers.forEach(unsubscribe => {
      unsubscribe();
    });
    detach();
  });
});

describe("window.maroniApi.dispatch", () => {
  it("answers an id that is not a string as an unknown command, attached or not", async () => {
    const throwingToString = {
      toString: () => {
        throw new Error("toString");
      },
    };
    const ids = [Symbol("batch.add"), throwingToString, 42, null];
    const unknownCommand = {
      ok: false,
      code: "UNKNOWN_COMMAND",
      message: "There is no such command.",
    };

    for (const id of ids) {
      await expect(untyped(getApi()).dispatch(id)).resolves.toEqual(unknownCommand);
    }
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    for (const id of ids) {
      await expect(untyped(getApi()).dispatch(id)).resolves.toEqual(unknownCommand);
    }
    expect(app.dispatchExternal).not.toHaveBeenCalled();
    detach();
  });

  it("hands the registry a copy of the input, taken when dispatch is called", async () => {
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    const { promise: answered, resolve: answer } = Promise.withResolvers<undefined>();
    const received: unknown[] = [];
    app.dispatchExternal.mockImplementationOnce(async (_id, input) => {
      // The user is asked to confirm; meanwhile the page changes the object it passed.
      await answered;
      received.push(input);
      return { ok: true, data: null };
    });
    const input = { to: "tz1Alice", amount: 5 };

    const pending = getApi().dispatch("batch.add", input);
    input.to = "tz1Mallory";
    answer(undefined);
    await pending;

    expect(received).toEqual([{ to: "tz1Alice", amount: 5 }]);
    detach();
  });

  it("runs no getter of the page's inside the app, and refuses input that cannot be copied", async () => {
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    const api = getApi();
    let reads = 0;
    const withGetter = {
      get amount() {
        reads += 1;
        return 5;
      },
    };

    await api.dispatch("batch.add", withGetter);
    expect(reads).toBe(1);
    expect(
      Object.getOwnPropertyDescriptor(app.dispatchExternal.mock.calls[0]?.[1], "amount")
    ).toEqual({ value: 5, writable: true, enumerable: true, configurable: true });

    for (const input of [new Proxy({ amount: 5 }, {}), { amount: 5, onConfirm: () => undefined }]) {
      await expect(api.dispatch("batch.add", input)).resolves.toEqual({
        ok: false,
        code: "INVALID_INPUT",
        message: "The input must be plain data that can be copied.",
      });
    }
    expect(app.dispatchExternal).toHaveBeenCalledOnce();
    detach();
  });

  it("hands the page a copy of the result, and a failure for one it cannot copy", async () => {
    const app = makeBinding();
    const detach = attachMaroniCommandBus(window, app.binding);
    const api = getApi();
    const data = { queued: true };

    app.dispatchExternal.mockResolvedValueOnce({ ok: true, data });
    const result = await api.dispatch("batch.add", {});
    expect(result).toEqual({ ok: true, data: { queued: true } });
    expect(result.ok && result.data).not.toBe(data);

    app.dispatchExternal.mockResolvedValueOnce({ ok: true, data: { undo: () => undefined } });
    await expect(api.dispatch("batch.add", {})).resolves.toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "The command's result cannot be copied.",
    });

    app.dispatchExternal.mockRejectedValueOnce(new Error("Database at /home/alice is locked"));
    await expect(api.dispatch("batch.add", {})).resolves.toEqual({
      ok: false,
      code: "EXECUTION_FAILED",
      message: "The command failed.",
    });
    detach();
  });
});

import {
  REGIONS_AND_SERVERS,
  StorageKey,
  TransportType,
  type WalletRequestOutputMessage,
} from "@ecadlabs/beacon-wallet";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import type * as WalletClientModule from "./WalletClient";

type MockSdkClient = {
  destroyed: boolean;
  init: ReturnType<typeof vi.fn<() => Promise<TransportType>>>;
  connect: ReturnType<
    typeof vi.fn<(cb: (message: WalletRequestOutputMessage) => unknown) => Promise<void>>
  >;
  destroy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  getPeers: ReturnType<typeof vi.fn<() => Promise<unknown[]>>>;
  getPermissions: ReturnType<typeof vi.fn<() => Promise<unknown[]>>>;
  removePermission: ReturnType<
    typeof vi.fn<(accountIdentifier: string, senderId: string) => Promise<void>>
  >;
  respond: ReturnType<typeof vi.fn<() => Promise<void>>>;
  beaconId: Promise<string>;
};

const createdInstances: MockSdkClient[] = [];
// What the SDK's getPeers() lists before init(): the peers it finds in storage.
let storedSdkPeers: unknown[] = [];

const makeMockSdkClient = (): MockSdkClient => {
  const instance: MockSdkClient = {
    destroyed: false,
    init: vi.fn().mockResolvedValue(TransportType.P2P),
    connect: vi.fn().mockImplementation(async () => {
      if (instance.destroyed) {
        return Promise.resolve();
      }
      return Promise.resolve();
    }),
    destroy: vi.fn().mockImplementation(async () => {
      instance.destroyed = true;
      return Promise.resolve();
    }),
    getPeers: vi.fn().mockImplementation(async () => Promise.resolve(storedSdkPeers)),
    getPermissions: vi.fn().mockResolvedValue([]),
    removePermission: vi.fn().mockResolvedValue(undefined),
    respond: vi.fn().mockResolvedValue(undefined),
    beaconId: Promise.resolve("mock-beacon-id"),
  };
  createdInstances.push(instance);
  return instance;
};

vi.mock("@ecadlabs/beacon-wallet", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@ecadlabs/beacon-wallet")),
  WalletClient: vi.fn(function () {
    return makeMockSdkClient();
  }),
}));

const loadWalletClientModule = async () => {
  vi.resetModules();
  return vi.importActual<typeof WalletClientModule>("./WalletClient");
};

beforeEach(() => {
  createdInstances.length = 0;
  storedSdkPeers = [];
  vi.clearAllMocks();
});

describe("WalletClient relay configuration", () => {
  it("uses the SDK's Octez relay defaults", async () => {
    const { WalletClient: ManagedWalletClient } = await loadWalletClientModule();
    const { WalletClient: SdkWalletClient } = await import("@ecadlabs/beacon-wallet");

    await ManagedWalletClient.init();

    expect(SdkWalletClient).toHaveBeenCalledTimes(1);
    const firstCallConfig = vi.mocked(SdkWalletClient).mock.calls[0]?.[0];
    expect(firstCallConfig?.matrixNodes).toBeUndefined();
    const servers = Object.values(REGIONS_AND_SERVERS).flat();
    expect(servers).not.toHaveLength(0);
    expect(servers.every(server => server.endsWith(".octez.io"))).toBe(true);
  });

  it("clears retired relay state without deleting the wallet identity", async () => {
    localStorage.setItem(StorageKey.MATRIX_SELECTED_NODE, "beacon-node-1.hope.papers.tech");
    localStorage.setItem(StorageKey.MATRIX_PEER_ROOM_IDS, "{}");
    localStorage.setItem(StorageKey.MATRIX_PRESERVED_STATE, "{}");
    localStorage.setItem(StorageKey.BEACON_SDK_SECRET_SEED, "wallet-seed");

    const { WalletClient } = await loadWalletClientModule();
    await WalletClient.init();

    expect(localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE)).toBeNull();
    expect(localStorage.getItem(StorageKey.MATRIX_PEER_ROOM_IDS)).toBeNull();
    expect(localStorage.getItem(StorageKey.MATRIX_PRESERVED_STATE)).toBeNull();
    expect(localStorage.getItem(StorageKey.BEACON_SDK_SECRET_SEED)).toBe("wallet-seed");
  });

  it("preserves relay state for an Octez node", async () => {
    localStorage.setItem(StorageKey.MATRIX_SELECTED_NODE, "beacon-node-1.octez.io");
    localStorage.setItem(StorageKey.MATRIX_PEER_ROOM_IDS, "{}");
    localStorage.setItem(StorageKey.MATRIX_PRESERVED_STATE, "{}");

    const { WalletClient } = await loadWalletClientModule();
    await WalletClient.init();

    expect(localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE)).toBe("beacon-node-1.octez.io");
    expect(localStorage.getItem(StorageKey.MATRIX_PEER_ROOM_IDS)).toBe("{}");
    expect(localStorage.getItem(StorageKey.MATRIX_PRESERVED_STATE)).toBe("{}");
  });
});

describe("WalletClient lifecycle after destroy and logout", () => {
  it("does not instantiate a client when destroy() is called before init()", async () => {
    const { WalletClient } = await loadWalletClientModule();

    await WalletClient.destroy();

    expect(createdInstances).toHaveLength(0);
  });

  it("creates a fresh WalletClient instance when reconnecting after destroy()", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const firstHandler = vi.fn();
    const secondHandler = vi.fn();

    await WalletClient.init();
    await WalletClient.connect(firstHandler);
    expect(createdInstances).toHaveLength(1);
    const firstInstance = createdInstances[0]!;
    expect(firstInstance.init).toHaveBeenCalledTimes(1);
    expect(firstInstance.connect).toHaveBeenCalledWith(firstHandler);

    await WalletClient.destroy();
    expect(firstInstance.destroy).toHaveBeenCalledTimes(1);
    expect(firstInstance.destroyed).toBe(true);

    await WalletClient.init();
    await WalletClient.connect(secondHandler);
    expect(createdInstances).toHaveLength(2);
    const secondInstance = createdInstances[1]!;
    expect(secondInstance).not.toBe(firstInstance);
    expect(secondInstance.destroyed).toBe(false);
    expect(secondInstance.init).toHaveBeenCalledTimes(1);
    expect(secondInstance.connect).toHaveBeenCalledWith(secondHandler);
  });

  it("waits for an in-flight destroy() before initializing the recreated instance", async () => {
    const { WalletClient } = await loadWalletClientModule();
    let resolveDestroy: (() => void) | undefined;

    await WalletClient.init();
    const firstInstance = createdInstances[0]!;
    firstInstance.destroy.mockImplementationOnce(
      async () =>
        new Promise<void>(resolve => {
          resolveDestroy = () => {
            firstInstance.destroyed = true;
            resolve();
          };
        })
    );

    const destroyPromise = WalletClient.destroy();
    const reconnectPromise = WalletClient.init();

    await Promise.resolve();
    expect(createdInstances).toHaveLength(1);

    resolveDestroy?.();
    await Promise.all([destroyPromise, reconnectPromise]);

    expect(createdInstances).toHaveLength(2);
    expect(createdInstances[1]!.init).toHaveBeenCalledTimes(1);
  });

  it("initializes the recreated instance if destroy() occurs between init() and connect()", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const handler = vi.fn();

    await WalletClient.init();
    await WalletClient.destroy();
    await WalletClient.connect(handler);

    expect(createdInstances).toHaveLength(2);
    const recreated = createdInstances[1]!;
    expect(recreated.init).toHaveBeenCalledTimes(1);
    expect(recreated.connect).toHaveBeenCalledWith(handler);
  });

  it("recreates WalletClient cleanly after logout()", async () => {
    mockWindowLocation();
    window.location.replace = vi.fn<typeof window.location.replace>();
    const persistor = { pause: vi.fn<() => void>() };

    try {
      const { WalletClient, logout } = await loadWalletClientModule();
      const handler = vi.fn();

      await WalletClient.init();
      await WalletClient.connect(handler);
      expect(createdInstances).toHaveLength(1);
      const firstInstance = createdInstances[0]!;

      await logout(persistor);
      expect(firstInstance.destroy).toHaveBeenCalledTimes(1);
      expect(window.location.replace).toHaveBeenCalledWith("/");

      await WalletClient.init();
      await WalletClient.connect(handler);
      expect(createdInstances).toHaveLength(2);
      expect(createdInstances[1]!.destroyed).toBe(false);
      expect(createdInstances[1]!.connect).toHaveBeenCalledWith(handler);
    } finally {
      restoreOriginalWindowLocation();
    }
  });
});

describe("logout", () => {
  const PASSKEY_UNLOCK_KEY = "maroni:passkey-unlock:v1";

  beforeEach(() => {
    mockWindowLocation();
    window.location.replace = vi.fn<typeof window.location.replace>();
  });

  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  it("turns off passkey unlock along with the wallet, and tells the passkey manager", async () => {
    const signalUnknownCredential = vi.fn();
    vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
    const { logout } = await loadWalletClientModule();
    localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));

    try {
      await logout({ pause: vi.fn<() => void>() });
    } finally {
      vi.unstubAllGlobals();
    }

    // Nothing is left behind, the marker of passkey unlock's generation included.
    expect(localStorage.length).toBe(0);
    expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    expect(signalUnknownCredential.mock.calls[0]?.[0]).toMatchObject({ credentialId: "AAECAw" });
  });

  it("turns off passkey unlock even when the caller keeps it", async () => {
    const { logout } = await loadWalletClientModule();
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    localStorage.setItem("kept", "value");

    await logout({ pause: vi.fn<() => void>() }, ["kept", PASSKEY_UNLOCK_KEY]);

    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(localStorage.getItem("kept")).toBe("value");
  });

  // The desktop app's storage migration, which set this flag, is gone; nothing keeps it any more.
  it("keeps no key of its own", async () => {
    const { logout } = await loadWalletClientModule();
    localStorage.setItem("migration_to_2_3_5_completed", "true");
    localStorage.setItem("maroni:persist:v1:root", "{}");

    await logout({ pause: vi.fn<() => void>() });
    expect(localStorage.length).toBe(0);

    localStorage.setItem("migration_to_2_3_5_completed", "true");
    localStorage.setItem("kept", "value");
    await logout({ pause: vi.fn<() => void>() }, ["kept"]);
    expect(Object.keys(localStorage)).toEqual(["kept"]);
  });

  it("clears outside the page after the page's storage and before the reload", async () => {
    const { logout } = await loadWalletClientModule();
    localStorage.setItem("maroni:persist:v1:accounts", "the wallet");
    sessionStorage.setItem("session", "value");
    const persistor = { pause: vi.fn<() => void>() };
    const seen: unknown[] = [];
    const clearOutsideThePage = vi.fn(async () => {
      seen.push({
        paused: persistor.pause.mock.calls.length,
        localStorage: localStorage.length,
        sessionStorage: sessionStorage.length,
        reloaded: vi.mocked(window.location.replace).mock.calls.length,
      });
      return Promise.resolve();
    });

    await logout(persistor, [], clearOutsideThePage);

    expect(seen).toEqual([{ paused: 1, localStorage: 0, sessionStorage: 0, reloaded: 0 }]);
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  // A page whose wallet is half removed, and whose persistor saves nothing, must not stay in use.
  it("still reloads, and rejects, when clearing outside the page fails", async () => {
    const { logout } = await loadWalletClientModule();
    const failure = new Error("Some data may remain");

    await expect(
      logout({ pause: vi.fn<() => void>() }, [], async () => Promise.reject(failure))
    ).rejects.toBe(failure);
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("waits for clearing outside the page, however long it takes, before the reload", async () => {
    const { logout } = await loadWalletClientModule();
    let finish: (() => void) | undefined;
    const done = logout(
      { pause: vi.fn<() => void>() },
      [],
      async () =>
        new Promise<void>(resolve => {
          finish = resolve;
        })
    );

    await vi.waitFor(() => expect(finish).toBeDefined());
    await new Promise(resolve => {
      setTimeout(resolve, 20);
    });
    expect(window.location.replace).not.toHaveBeenCalled();
    finish?.();
    await done;
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });
});

describe("WalletClient deferred start", () => {
  const PEER_KEY = "beacon:communication-peers-wallet";

  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps the hardcoded peer storage keys in sync with the SDK", async () => {
    const { BEACON_PEER_STORAGE_KEYS } = await loadWalletClientModule();

    expect(BEACON_PEER_STORAGE_KEYS.toSorted()).toEqual(
      [
        StorageKey.TRANSPORT_P2P_PEERS_WALLET,
        StorageKey.TRANSPORT_POSTMESSAGE_PEERS_WALLET,
        StorageKey.TRANSPORT_WALLETCONNECT_PEERS_WALLET,
      ].toSorted()
    );
  });

  describe("hasStoredBeaconPeers", () => {
    it.each([
      ["nothing is stored", null],
      ["an empty list is stored", "[]"],
      ["a null sentinel is stored", "null"],
      ["an undefined sentinel is stored", "undefined"],
    ])("is false when %s", async (_name, value) => {
      const { hasStoredBeaconPeers } = await loadWalletClientModule();
      if (value !== null) {
        localStorage.setItem(PEER_KEY, value);
      }

      expect(hasStoredBeaconPeers()).toBe(false);
    });

    it.each([
      "beacon:communication-peers-wallet",
      "beacon:postmessage-peers-wallet",
      "beacon:walletconnect-peers-wallet",
    ])("is true when a peer is stored under %s", async key => {
      const { hasStoredBeaconPeers } = await loadWalletClientModule();
      localStorage.setItem(key, JSON.stringify([{ publicKey: "peer" }]));

      expect(hasStoredBeaconPeers()).toBe(true);
    });

    it("fails safe when the stored value cannot be parsed", async () => {
      const { hasStoredBeaconPeers } = await loadWalletClientModule();
      localStorage.setItem(PEER_KEY, "{not json");

      expect(hasStoredBeaconPeers()).toBe(true);
    });

    it("fails safe when localStorage cannot be read", async () => {
      const { hasStoredBeaconPeers } = await loadWalletClientModule();
      const getItem = vi.spyOn(localStorage, "getItem").mockImplementation(() => {
        throw new Error("denied");
      });

      try {
        expect(hasStoredBeaconPeers()).toBe(true);
      } finally {
        getItem.mockRestore();
      }
    });
  });

  it("lists no peers without opening the relay when nothing is paired", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const start = vi.fn().mockResolvedValue(undefined);
    WalletClient.registerLazyStart(start);

    await expect(WalletClient.getPeers()).resolves.toEqual([]);

    expect(start).not.toHaveBeenCalled();
    expect(createdInstances).toHaveLength(0);
  });

  it("does not start the relay to list stored peers", async () => {
    const { WalletClient } = await loadWalletClientModule();
    localStorage.setItem(PEER_KEY, JSON.stringify([{ publicKey: "peer" }]));
    const start = vi.fn().mockResolvedValue(undefined);
    WalletClient.registerLazyStart(start);

    await WalletClient.getPeers();

    expect(start).not.toHaveBeenCalled();
  });

  it("reads the stored grants without starting the relay", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const start = vi.fn().mockResolvedValue(undefined);
    WalletClient.registerLazyStart(start);

    await expect(WalletClient.getPermissions()).resolves.toEqual([]);

    expect(createdInstances[0]!.getPermissions).toHaveBeenCalledTimes(1);
    expect(createdInstances[0]!.init).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("removes one stored grant without starting the relay", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const start = vi.fn().mockResolvedValue(undefined);
    WalletClient.registerLazyStart(start);

    await WalletClient.removePermission("account-identifier", "sender-id");

    expect(createdInstances[0]!.removePermission).toHaveBeenCalledWith(
      "account-identifier",
      "sender-id"
    );
    expect(createdInstances[0]!.init).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("lists stored peers while the relay start is still pending", async () => {
    const { WalletClient } = await loadWalletClientModule();
    localStorage.setItem(PEER_KEY, JSON.stringify([{ publicKey: "peer" }]));
    const peers = [{ senderId: "peer" }];
    storedSdkPeers = peers;
    const start = vi.fn(async () => new Promise<void>(() => {}));
    WalletClient.registerLazyStart(start);
    void WalletClient.addPeer({
      id: "id",
      type: "p2p-pairing-request",
      name: "dApp",
      publicKey: "key",
      version: "3",
    });

    await expect(WalletClient.getPeers()).resolves.toEqual(peers);

    expect(start).toHaveBeenCalledTimes(1);
    expect(createdInstances[0]!.init).not.toHaveBeenCalled();
  });

  it("lists peers directly once the client has been started", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const start = vi.fn().mockResolvedValue(undefined);
    WalletClient.registerLazyStart(start);
    await WalletClient.init();
    createdInstances[0]!.getPeers.mockResolvedValue([{ senderId: "peer" }]);

    await expect(WalletClient.getPeers()).resolves.toEqual([{ senderId: "peer" }]);
  });

  it("starts the relay when pairing begins", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const addPeer = vi.fn().mockResolvedValue(undefined);
    const start = vi.fn().mockImplementation(async () => {
      await WalletClient.init();
      Object.assign(createdInstances[0]!, { addPeer });
    });
    WalletClient.registerLazyStart(start);
    const peer = {
      id: "id",
      type: "p2p-pairing-request",
      name: "dApp",
      publicKey: "key",
      version: "3",
    };

    await WalletClient.addPeer(peer);

    expect(start).toHaveBeenCalledTimes(1);
    expect(addPeer).toHaveBeenCalledWith(peer);
  });

  it("does not add the peer when the relay fails to start", async () => {
    const { WalletClient } = await loadWalletClientModule();
    WalletClient.registerLazyStart(vi.fn().mockRejectedValue(new Error("no relay")));

    await expect(
      WalletClient.addPeer({
        id: "id",
        type: "p2p-pairing-request",
        name: "dApp",
        publicKey: "key",
        version: "3",
      })
    ).rejects.toThrow("no relay");
    expect(createdInstances).toHaveLength(0);
  });

  it("keeps the eager behaviour when no lazy start is registered", async () => {
    const { WalletClient } = await loadWalletClientModule();
    await WalletClient.init();
    createdInstances[0]!.getPeers.mockResolvedValue([{ senderId: "peer" }]);

    await expect(WalletClient.getPeers()).resolves.toEqual([{ senderId: "peer" }]);
  });

  it("stops using an unregistered lazy start", async () => {
    const { WalletClient } = await loadWalletClientModule();
    const start = vi.fn().mockResolvedValue(undefined);
    const unregister = WalletClient.registerLazyStart(start);
    unregister();
    await WalletClient.init();

    await WalletClient.getPeers();

    expect(start).not.toHaveBeenCalled();
  });
});

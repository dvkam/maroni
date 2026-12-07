import {
  REGIONS_AND_SERVERS,
  StorageKey,
  TransportType,
  type WalletRequestOutputMessage,
} from "@ecadlabs/beacon-wallet";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";
import { type Persistor } from "redux-persist";

import type * as WalletClientModule from "./WalletClient";

type MockSdkClient = {
  destroyed: boolean;
  init: ReturnType<typeof vi.fn<() => Promise<TransportType>>>;
  connect: ReturnType<
    typeof vi.fn<(cb: (message: WalletRequestOutputMessage) => unknown) => Promise<void>>
  >;
  destroy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  getPeers: ReturnType<typeof vi.fn<() => Promise<unknown[]>>>;
  respond: ReturnType<typeof vi.fn<() => Promise<void>>>;
  beaconId: Promise<string>;
};

const createdInstances: MockSdkClient[] = [];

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
    getPeers: vi.fn().mockResolvedValue([]),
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
    const persistor: Persistor = {
      pause: vi.fn<() => void>(),
      persist: vi.fn<() => void>(),
      purge: vi.fn(),
      flush: vi.fn(),
      dispatch: vi.fn(),
      getState: vi.fn(),
      subscribe: vi.fn(),
    };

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

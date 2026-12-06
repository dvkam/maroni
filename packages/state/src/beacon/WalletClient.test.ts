import {
  type WalletClient as BeaconWalletClient,
  REGIONS_AND_SERVERS,
  StorageKey,
} from "@ecadlabs/beacon-wallet";

jest.mock("@ecadlabs/beacon-wallet", () => ({
  ...jest.requireActual("@ecadlabs/beacon-wallet"),
  WalletClient: jest.fn(),
}));

const loadWalletClient = () => jest.isolateModules(() => jest.requireActual("./WalletClient"));

describe("WalletClient relay configuration", () => {
  it("uses the SDK's Octez relay defaults", () => {
    jest.isolateModules(() => {
      const { WalletClient } = jest.requireMock<{ WalletClient: typeof BeaconWalletClient }>(
        "@ecadlabs/beacon-wallet"
      );
      jest.requireActual("./WalletClient");

      expect(WalletClient).toHaveBeenCalledTimes(1);
      expect(WalletClient).not.toHaveBeenCalledWith(
        expect.objectContaining({ matrixNodes: expect.anything() })
      );
      const servers = Object.values(REGIONS_AND_SERVERS).flat();
      expect(servers).not.toHaveLength(0);
      expect(servers.every(server => server.endsWith(".octez.io"))).toBe(true);
    });
  });

  it("clears retired relay state without deleting the wallet identity", () => {
    localStorage.setItem(StorageKey.MATRIX_SELECTED_NODE, "beacon-node-1.hope.papers.tech");
    localStorage.setItem(StorageKey.MATRIX_PEER_ROOM_IDS, "{}");
    localStorage.setItem(StorageKey.MATRIX_PRESERVED_STATE, "{}");
    localStorage.setItem(StorageKey.BEACON_SDK_SECRET_SEED, "wallet-seed");

    loadWalletClient();

    expect(localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE)).toBeNull();
    expect(localStorage.getItem(StorageKey.MATRIX_PEER_ROOM_IDS)).toBeNull();
    expect(localStorage.getItem(StorageKey.MATRIX_PRESERVED_STATE)).toBeNull();
    expect(localStorage.getItem(StorageKey.BEACON_SDK_SECRET_SEED)).toBe("wallet-seed");
  });

  it("preserves relay state for an Octez node", () => {
    localStorage.setItem(StorageKey.MATRIX_SELECTED_NODE, "beacon-node-1.octez.io");
    localStorage.setItem(StorageKey.MATRIX_PEER_ROOM_IDS, "{}");
    localStorage.setItem(StorageKey.MATRIX_PRESERVED_STATE, "{}");

    loadWalletClient();

    expect(localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE)).toBe("beacon-node-1.octez.io");
    expect(localStorage.getItem(StorageKey.MATRIX_PEER_ROOM_IDS)).toBe("{}");
    expect(localStorage.getItem(StorageKey.MATRIX_PRESERVED_STATE)).toBe("{}");
  });
});

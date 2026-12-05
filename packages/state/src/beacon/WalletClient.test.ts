import {
  type WalletClient as BeaconWalletClient,
  Regions,
  StorageKey,
} from "@airgap/beacon-wallet";

jest.mock("@airgap/beacon-wallet", () => ({
  ...jest.requireActual("@airgap/beacon-wallet"),
  WalletClient: jest.fn(),
}));

const loadWalletClient = () => jest.isolateModules(() => jest.requireActual("./WalletClient"));

describe("WalletClient relay configuration", () => {
  it("uses Octez relays and replaces every retired default region", () => {
    jest.isolateModules(() => {
      const { WalletClient } = jest.requireMock<{ WalletClient: typeof BeaconWalletClient }>(
        "@airgap/beacon-wallet"
      );
      jest.requireActual("./WalletClient");

      expect(WalletClient).toHaveBeenCalledWith(
        expect.objectContaining({
          matrixNodes: {
            [Regions.EUROPE_WEST]: [
              "beacon-node-1.octez.io",
              "beacon-node-2.octez.io",
              "beacon-node-3.octez.io",
              "beacon-node-4.octez.io",
              "beacon-node-5.octez.io",
              "beacon-node-6.octez.io",
              "beacon-node-7.octez.io",
              "beacon-node-8.octez.io",
            ],
            [Regions.NORTH_AMERICA_EAST]: [],
            [Regions.NORTH_AMERICA_WEST]: [],
            [Regions.ASIA_EAST]: [],
            [Regions.AUSTRALIA]: [],
          },
        })
      );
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

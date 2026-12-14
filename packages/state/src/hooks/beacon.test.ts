import { NetworkType, type PermissionInfo, PermissionScope } from "@ecadlabs/beacon-wallet";
import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import {
  useAddBeaconConnection,
  useGetBeaconConnectionInfo,
  useRemoveBeaconConnection,
  useRemoveBeaconGrant,
  useResetBeaconConnections,
} from "./beacon";
import { WalletClient } from "../beacon/WalletClient";
import { beaconActions } from "../slices";
import { type MaroniStore, makeStore } from "../store";
import { act, renderHook } from "../testUtils";

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

const dAppId1 = "test-dAppId-0";
const dAppId2 = "test-dAppId-1";

const pkh1 = mockMnemonicAccount(0).address.pkh;
const pkh2 = mockSocialAccount(1).address.pkh;

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
});

const addConnection = (dAppId: string, accountPkh: RawPkh, networkType: NetworkType) =>
  store.dispatch(beaconActions.addConnection({ dAppId, accountPkh, networkType }));

const connectionInfo = (accountPkh: RawPkh, networkType: NetworkType) => ({
  accountPkh,
  networkType,
});

describe("useGetConnectedAccount", () => {
  it("returns undefined when no connection for dAppId is stored", () => {
    const view = renderHook(() => useGetBeaconConnectionInfo(dAppId1), { store });

    expect(view.result.current).toBeUndefined();
  });

  it("returns connected account pkh by given dAppId", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);

    const view = renderHook(() => useGetBeaconConnectionInfo(dAppId2), { store });

    expect(view.result.current).toEqual(connectionInfo(pkh2, legacyGhostnet));
  });
});

describe("useResetConnections", () => {
  it("removes all connections from BeaconSlice", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);

    const {
      result: { current: resetBeaconSlice },
    } = renderHook(() => useResetBeaconConnections(), { store });
    resetBeaconSlice();

    expect(store.getState().beacon).toEqual({});
  });
});

describe("useAddConnection", () => {
  it("adds connection to BeaconSlice", () => {
    addConnection(dAppId1, pkh1, legacyGhostnet);

    const {
      result: { current: addConnectionHook },
    } = renderHook(() => useAddBeaconConnection(), { store });
    addConnectionHook(dAppId2, pkh2, NetworkType.MAINNET);

    expect(store.getState().beacon).toEqual({
      [dAppId1]: connectionInfo(pkh1, legacyGhostnet),
      [dAppId2]: connectionInfo(pkh2, NetworkType.MAINNET),
    });
  });

  it("overrides connection with the same dAppId", () => {
    addConnection(dAppId1, pkh1, legacyGhostnet);

    const {
      result: { current: addConnectionHook },
    } = renderHook(() => useAddBeaconConnection(), { store });
    addConnectionHook(dAppId1, pkh2, NetworkType.MAINNET);

    expect(store.getState().beacon).toEqual({
      [dAppId1]: connectionInfo(pkh2, NetworkType.MAINNET),
    });
  });
});

const permission = (address: RawPkh, accountIdentifier: string, connectedAt: number) =>
  ({
    accountIdentifier,
    senderId: dAppId1,
    appMetadata: { senderId: dAppId1, name: "dApp" },
    website: "",
    address,
    network: { type: NetworkType.MAINNET },
    scopes: [PermissionScope.SIGN],
    connectedAt,
  }) satisfies PermissionInfo;

describe("useRemoveBeaconGrant", () => {
  it("removes one grant of a dApp and keeps it connected", async () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    vi.mocked(WalletClient.getPermissions).mockResolvedValueOnce([permission(pkh1, "current", 2)]);

    const {
      result: { current: removeGrant },
    } = renderHook(() => useRemoveBeaconGrant(), { store });
    await act(async () => removeGrant({ peerId: dAppId1, accountIdentifier: "earlier" }));

    expect(WalletClient.removePermission).toHaveBeenCalledWith("earlier", dAppId1);
    expect(WalletClient.removePeer).not.toHaveBeenCalled();
    expect(store.getState().beacon).toEqual({
      [dAppId1]: { ...connectionInfo(pkh1, NetworkType.MAINNET), scopes: [PermissionScope.SIGN] },
    });
  });

  it("keeps the recorded grant when permission removal fails", async () => {
    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId1,
        accountPkh: pkh1,
        networkType: NetworkType.MAINNET,
        scopes: [PermissionScope.SIGN],
      })
    );
    const before = store.getState().beacon;
    vi.mocked(WalletClient.removePermission).mockRejectedValueOnce(new Error("Removal failed"));
    const { result } = renderHook(() => useRemoveBeaconGrant(), { store });
    await act(async () => {
      await expect(
        result.current({ peerId: dAppId1, accountIdentifier: "current" })
      ).rejects.toThrow("Removal failed");
    });
    expect(store.getState().beacon).toBe(before);
  });

  it("invalidates the fallback if the SDK list cannot be read after removal", async () => {
    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId1,
        accountPkh: pkh1,
        networkType: NetworkType.MAINNET,
        scopes: [PermissionScope.SIGN],
      })
    );
    vi.mocked(WalletClient.getPermissions).mockRejectedValueOnce(new Error("SDK list unavailable"));
    const { result } = renderHook(() => useRemoveBeaconGrant(), { store });
    await act(async () => {
      await expect(
        result.current({ peerId: dAppId1, accountIdentifier: "current" })
      ).rejects.toThrow("SDK list unavailable");
    });
    expect(store.getState().beacon).not.toHaveProperty(dAppId1);
  });

  it("does not revive a removed grant from the recorded fallback", async () => {
    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId1,
        accountPkh: pkh1,
        networkType: NetworkType.MAINNET,
        scopes: [PermissionScope.SIGN],
      })
    );
    vi.mocked(WalletClient.getPermissions).mockResolvedValueOnce([]);
    const { result } = renderHook(() => useRemoveBeaconGrant(), { store });
    await act(async () => result.current({ peerId: dAppId1, accountIdentifier: "current" }));
    expect(store.getState().beacon).not.toHaveProperty(dAppId1);
  });

  it("moves Maroni's record of the dApp to a grant that remains", async () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    vi.mocked(WalletClient.getPermissions).mockResolvedValueOnce([permission(pkh2, "earlier", 1)]);

    const {
      result: { current: removeGrant },
    } = renderHook(() => useRemoveBeaconGrant(), { store });
    await act(async () => removeGrant({ peerId: dAppId1, accountIdentifier: "current" }));

    expect(store.getState().beacon).toEqual({
      [dAppId1]: { ...connectionInfo(pkh2, NetworkType.MAINNET), scopes: [PermissionScope.SIGN] },
    });
  });
});

describe("useRemoveConnection", () => {
  it("removes connection from BeaconSlice", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);

    const {
      result: { current: removeConnection },
    } = renderHook(() => useRemoveBeaconConnection(), { store });
    removeConnection(dAppId2);

    expect(store.getState().beacon).toEqual({
      [dAppId1]: connectionInfo(pkh1, NetworkType.MAINNET),
    });
  });
});

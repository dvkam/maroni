import { NetworkType, PermissionScope } from "@ecadlabs/beacon-wallet";
import { mockMnemonicAccount, mockSecretKeyAccount, mockSocialAccount } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import { beaconActions } from "./beacon";
import { type MaroniStore, makeStore } from "../store";

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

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

describe("Beacon slice", () => {
  const dAppId1 = "test-dAppId-0";
  const dAppId2 = "test-dAppId-1";

  const pkh1 = mockMnemonicAccount(0).address.pkh;
  const pkh2 = mockSocialAccount(1).address.pkh;
  const pkh3 = mockSecretKeyAccount(2).address.pkh;

  it("is initialized with empty state by default", () => {
    expect(store.getState().beacon).toEqual({});
  });

  it("adds new connections", () => {
    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId1,
        accountPkh: pkh1,
        networkType: NetworkType.MAINNET,
      })
    );
    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId2,
        accountPkh: pkh2,
        networkType: legacyGhostnet,
      })
    );

    expect(store.getState().beacon).toEqual({
      [dAppId1]: connectionInfo(pkh1, NetworkType.MAINNET),
      [dAppId2]: connectionInfo(pkh2, legacyGhostnet),
    });
  });

  it("copies approved scopes instead of retaining the request's mutable list", () => {
    const scopes = [PermissionScope.SIGN];
    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId1,
        accountPkh: pkh1,
        networkType: NetworkType.MAINNET,
        scopes,
      })
    );
    scopes.push(PermissionScope.OPERATION_REQUEST);
    expect(store.getState().beacon[dAppId1]?.scopes).toEqual([PermissionScope.SIGN]);
  });

  it("removes connections for a given dAppId", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);

    store.dispatch(beaconActions.removeConnection(dAppId1));

    expect(store.getState().beacon).toEqual({
      [dAppId2]: connectionInfo(pkh2, legacyGhostnet),
    });
  });

  it("removes connections for given accounts", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);
    addConnection(dAppId2, pkh3, legacyGhostnet);

    store.dispatch(beaconActions.removeConnections([pkh1, pkh2]));

    expect(store.getState().beacon).toEqual({
      [dAppId2]: connectionInfo(pkh3, legacyGhostnet),
    });
  });

  it("replaces connections with the same dAppId", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);

    store.dispatch(
      beaconActions.addConnection({
        dAppId: dAppId1,
        accountPkh: pkh3,
        networkType: NetworkType.CUSTOM,
      })
    );

    expect(store.getState().beacon).toEqual({
      [dAppId1]: connectionInfo(pkh3, NetworkType.CUSTOM),
      [dAppId2]: connectionInfo(pkh2, legacyGhostnet),
    });
  });

  it("resets the state", () => {
    addConnection(dAppId1, pkh1, NetworkType.MAINNET);
    addConnection(dAppId2, pkh2, legacyGhostnet);

    store.dispatch(beaconActions.reset());

    expect(store.getState().beacon).toEqual({});
  });
});

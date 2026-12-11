import {
  type ExtendedPeerInfo,
  NetworkType,
  type PermissionInfo,
  PermissionScope,
} from "@ecadlabs/beacon-wallet";
import { type QueryClient } from "@tanstack/react-query";
import {
  makeAccountOperations,
  mockImplicitAccount,
  mockMultisigAccount,
  mockTezOperation,
  rawAccountFixture,
} from "@maroni/core";
import { GHOSTNET, MAINNET } from "@maroni/tezos";

import { type SessionTypes } from "@walletconnect/types";

import { useRemoveDependenciesAndMultisigs } from "./removeAccountDependencies";
import { WalletClient } from "../beacon/WalletClient";
import {
  makeQueryClient,
  queryKeys,
  setAccountStatesData,
  setPendingOperationsData,
} from "../queries";
import { batchesActions, beaconActions, multisigsActions } from "../slices";
import { type MaroniStore, makeStore } from "../store";
import { act, addTestAccount, renderHook } from "../testUtils";
import { walletKit } from "../walletConnect";

vi.mock("../walletConnect", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("../walletConnect")),
  walletKit: {
    getActiveSessions: vi.fn(),
    disconnectSession: vi.fn(),
  },
}));

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

// The parts of a session that tell which account it was approved for.
const session = (topic: string, pkh: string) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the hook reads only topic and namespaces
  ({
    topic,
    namespaces: {
      tezos: {
        accounts: [`tezos:mainnet:${pkh}`],
        methods: ["tezos_sign", "tezos_send"],
        events: [],
      },
    },
  }) as unknown as SessionTypes.Struct;

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
  vi.spyOn(WalletClient, "getPeers").mockResolvedValue([]);
  vi.mocked(walletKit.getActiveSessions).mockReturnValue({});
  vi.mocked(walletKit.disconnectSession).mockResolvedValue();
});

describe("useRemoveDependenciesAndMultisigs", () => {
  describe("without dependant multisigs", () => {
    const account0 = mockImplicitAccount(0);
    const account1 = mockImplicitAccount(1);
    const account2 = mockImplicitAccount(2);

    it("removes batches related to the given accounts", () => {
      const accountOperations1 = makeAccountOperations(account0, mockImplicitAccount(0), [
        mockTezOperation(0),
        mockTezOperation(1),
      ]);
      const accountOperations2 = makeAccountOperations(account1, mockImplicitAccount(1), [
        mockTezOperation(1),
        mockTezOperation(3),
      ]);
      const accountOperations3 = makeAccountOperations(account2, mockImplicitAccount(2), [
        mockTezOperation(0),
      ]);
      store.dispatch(batchesActions.add({ operations: accountOperations1, network: MAINNET }));
      store.dispatch(batchesActions.add({ operations: accountOperations2, network: MAINNET }));
      store.dispatch(batchesActions.add({ operations: accountOperations3, network: GHOSTNET }));

      const {
        result: { current: removeAccountsDependencies },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store });
      act(() => removeAccountsDependencies([account1, account2]));

      expect(store.getState().batches[MAINNET.name]).toEqual([accountOperations1]);
      expect(store.getState().batches[GHOSTNET.name]).toEqual([]);
    });

    describe("for peers", () => {
      const peersData: ExtendedPeerInfo[] = [
        {
          name: "dApp-1",
          publicKey: "e15835f5b7bb7fae5a3ddbe3c71b3cdd9ee0a5ea2586f04e7669e9040f61810c",
          senderId: "2MqUhvyAJy3UY",
          type: "p2p-pairing-request",
          id: "test-id-1",
          version: "v1",
        },
        {
          name: "dApp-2",
          publicKey: "e15835f5b7bb7fae5a3ddbe3c71b3cdd9ee0a5ea2586f04e7669e9040f61810b",
          senderId: "2UJwaEUy23W3g",
          type: "p2p-pairing-request",
          id: "test-id-2",
          version: "v1.5",
        },
        {
          name: "dApp-3",
          publicKey: "e15835f5b7bb7fae5a3ddbe3c71b3cdd9ee0a5ea2586f04e7669e9040f61810a",
          senderId: "3obHXJP1D8QrB",
          type: "p2p-pairing-request",
          id: "test-id-3",
          version: "v2",
        },
      ];
      const connections = [
        {
          dAppId: peersData[0]!.senderId,
          accountPkh: account0.address.pkh,
          networkType: NetworkType.MAINNET,
        },
        {
          dAppId: peersData[1]!.senderId,
          accountPkh: account1.address.pkh,
          networkType: legacyGhostnet,
        },
        {
          dAppId: peersData[2]!.senderId,
          accountPkh: account2.address.pkh,
          networkType: NetworkType.CUSTOM,
        },
      ];

      beforeEach(() => {
        connections.forEach(connection => {
          store.dispatch(beaconActions.addConnection(connection));
        });
        vi.spyOn(WalletClient, "getPeers").mockResolvedValue(peersData);
        vi.spyOn(WalletClient, "removePeer").mockResolvedValue();
      });

      it("removes the stored pairings of the given accounts before the peer list has loaded", async () => {
        // Rendered before the peers query resolves: its cached list is still the empty initial data.
        const {
          result: { current: removeAccountsDependencies },
        } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store });

        act(() => removeAccountsDependencies([account0, account2]));

        await vi.waitFor(() => expect(WalletClient.removePeer).toHaveBeenCalledTimes(2));
        expect(WalletClient.removePeer).toHaveBeenCalledWith(peersData[0], true);
        expect(WalletClient.removePeer).toHaveBeenCalledWith(peersData[2], true);
      });

      it("removes related connections from the beacon slice", () => {
        const {
          result: { current: removeAccountsDependencies },
        } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store });

        act(() => removeAccountsDependencies([account0, account2]));

        expect(store.getState().beacon).toEqual({
          [connections[1]!.dAppId]: {
            accountPkh: connections[1]!.accountPkh,
            networkType: connections[1]!.networkType,
          },
        });
      });

      it("removes a grant left for a removed account from a dApp now connected with another", async () => {
        const permission = (address: string, accountIdentifier: string): PermissionInfo => ({
          accountIdentifier,
          senderId: peersData[1]!.senderId,
          appMetadata: { senderId: peersData[1]!.senderId, name: "dApp-2" },
          website: "",
          address,
          network: { type: NetworkType.MAINNET },
          scopes: [PermissionScope.SIGN],
          connectedAt: 1,
        });
        vi.mocked(WalletClient.getPermissions).mockResolvedValueOnce([
          permission(account0.address.pkh, "earlier"),
          permission(account1.address.pkh, "current"),
        ]);
        const {
          result: { current: removeAccountsDependencies },
        } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store });

        act(() => removeAccountsDependencies([account0]));

        await vi.waitFor(() =>
          expect(WalletClient.removePermission).toHaveBeenCalledWith(
            "earlier",
            peersData[1]!.senderId
          )
        );
        expect(WalletClient.removePermission).toHaveBeenCalledTimes(1);
        // dApp-2's latest connection is with account1: it stays.
        expect(WalletClient.removePeer).toHaveBeenCalledTimes(1);
        expect(WalletClient.removePeer).toHaveBeenCalledWith(peersData[0], true);
      });
    });

    describe("for WalletConnect sessions", () => {
      it("ends the sessions of the given accounts and leaves the others", async () => {
        vi.mocked(walletKit.getActiveSessions).mockReturnValue({
          first: session("first", account0.address.pkh),
          second: session("second", account1.address.pkh),
          third: session("third", account2.address.pkh),
        });
        const {
          result: { current: removeAccountsDependencies },
        } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store });

        act(() => removeAccountsDependencies([account0, account2]));

        await vi.waitFor(() => expect(walletKit.disconnectSession).toHaveBeenCalledTimes(2));
        const reason = { code: 6000, message: "User disconnected." };
        expect(walletKit.disconnectSession).toHaveBeenCalledWith({ topic: "first", reason });
        expect(walletKit.disconnectSession).toHaveBeenCalledWith({ topic: "third", reason });
        expect(store.getState().walletconnect.peerListUpdatedToggle).toBe(true);
      });

      it("ends no session when none is for the given accounts", async () => {
        vi.mocked(walletKit.getActiveSessions).mockReturnValue({
          second: session("second", account1.address.pkh),
        });
        const {
          result: { current: removeAccountsDependencies },
        } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store });

        act(() => removeAccountsDependencies([account0]));

        await vi.waitFor(() => expect(walletKit.getActiveSessions).toHaveBeenCalled());
        expect(walletKit.disconnectSession).not.toHaveBeenCalled();
      });
    });

    it("removes assets data directly related to the given accounts", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: account0.address.pkh,
          balance: 11,
          stakedBalance: 1,
          unstakedBalance: 1,
          delegate: null,
        }),
        rawAccountFixture({
          address: account1.address.pkh,
          balance: 22,
          stakedBalance: 1,
          unstakedBalance: 1,
          delegate: null,
        }),
        rawAccountFixture({
          address: account2.address.pkh,
          balance: 33,
          stakedBalance: 1,
          unstakedBalance: 1,
          delegate: null,
        }),
      ]);

      const {
        result: { current: removeAccountsDependencies },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store, queryClient });
      act(() => removeAccountsDependencies([account0, account2]));

      expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).toEqual({
        [account1.address.pkh]: {
          balance: 20,
          delegate: null,
          stakedBalance: 1,
        },
      });
    });
  });

  describe("with dependant multisigs", () => {
    // Only account2 is considered not to be removed.
    const account0 = mockImplicitAccount(0); // account not in storage, being deleted
    const account1 = mockImplicitAccount(1); // account in storage, being deleted
    const account2 = mockImplicitAccount(2); // account in storage, not being deleted
    const account3 = mockImplicitAccount(3); // account not in storage, not being deleted

    // Only multisig1 is considered not to be removed.
    const multisig0 = mockMultisigAccount(0, [account0.address, account1.address]);
    const multisig1 = mockMultisigAccount(1, [
      account1.address,
      account2.address,
      account3.address,
    ]);
    const multisig2 = mockMultisigAccount(2, [account3.address]);

    beforeEach(() =>
      [account1, account2, multisig0, multisig1, multisig2].forEach(account =>
        addTestAccount(store, account, queryClient)
      )
    );

    it("does not removes multisigs from the cache", () => {
      const {
        result: { current: removeMultisigs },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store, queryClient });

      act(() => removeMultisigs([account0, account1]));

      expect(queryClient.getQueryData(queryKeys.multisigs(MAINNET))).toEqual([
        multisig0,
        multisig1,
        multisig2,
      ]);
    });

    it("removes multisig labels from the storage", () => {
      store.dispatch(
        multisigsActions.addMultisigLabel({ pkh: multisig0.address.pkh, label: "Multisig 0" })
      );
      store.dispatch(
        multisigsActions.addMultisigLabel({ pkh: multisig1.address.pkh, label: "Multisig 1" })
      );
      store.dispatch(
        multisigsActions.addMultisigLabel({ pkh: multisig2.address.pkh, label: "Multisig 2" })
      );

      const {
        result: { current: removeMultisigs },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store, queryClient });

      act(() => removeMultisigs([account0, account1]));

      expect(store.getState().multisigs.labelsMap).toEqual({
        [multisig1.address.pkh]: "Multisig 1",
      });
    });

    it("removes multisig pending operations from the cache", () => {
      const multisigOperationFixture = {
        id: "1",
        bigmapId: 0,
        rawActions:
          '[{"prim":"DROP"},{"prim":"NIL","args":[{"prim":"operation"}]},{"prim":"PUSH","args":[{"prim":"key_hash"},{"bytes":"005fd0a7ece135cecfd71fcf78cf6656d5047fb980"}]},{"prim":"IMPLICIT_ACCOUNT"},{"prim":"PUSH","args":[{"prim":"mutez"},{"int":"100000"}]},{"prim":"UNIT"},{"prim":"TRANSFER_TOKENS"},{"prim":"CONS"}]',
        approvals: [{ type: "implicit" as const, pkh: "pkh" }],
      };
      // pendingOperationsBigmapId is the same as multisig's index
      setPendingOperationsData(queryClient, MAINNET, [
        { ...multisigOperationFixture, id: "0", bigmapId: 0 },
        { ...multisigOperationFixture, id: "1", bigmapId: 0 },
        { ...multisigOperationFixture, id: "2", bigmapId: 1 },
        { ...multisigOperationFixture, id: "3", bigmapId: 1 },
        { ...multisigOperationFixture, id: "4", bigmapId: 2 },
      ]);
      const {
        result: { current: removeMultisigs },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store, queryClient });

      act(() => removeMultisigs([account0, account1]));

      expect(queryClient.getQueryData(queryKeys.pendingOperations(MAINNET))).toEqual({
        "1": [
          { ...multisigOperationFixture, id: "2", bigmapId: 1 },
          { ...multisigOperationFixture, id: "3", bigmapId: 1 },
        ],
      });
    });

    it("removes batches related to the obsolete multisig accounts", () => {
      const accountOperations1 = makeAccountOperations(multisig0, mockImplicitAccount(0), [
        mockTezOperation(0),
        mockTezOperation(1),
      ]);
      const accountOperations2 = makeAccountOperations(multisig1, mockImplicitAccount(1), [
        mockTezOperation(1),
        mockTezOperation(3),
      ]);
      const accountOperations3 = makeAccountOperations(multisig2, mockImplicitAccount(2), [
        mockTezOperation(0),
      ]);
      store.dispatch(batchesActions.add({ operations: accountOperations1, network: MAINNET }));
      store.dispatch(batchesActions.add({ operations: accountOperations2, network: MAINNET }));
      store.dispatch(batchesActions.add({ operations: accountOperations3, network: GHOSTNET }));

      const {
        result: { current: removeAccountsDependencies },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store, queryClient });
      act(() => removeAccountsDependencies([account0, account1]));

      expect(store.getState().batches[MAINNET.name]).toEqual([accountOperations2]);
      expect(store.getState().batches[GHOSTNET.name]).toEqual([]);
    });

    it("removes assets data directly related to the obsolete multisig accounts", () => {
      setAccountStatesData(queryClient, MAINNET, [
        rawAccountFixture({
          address: multisig0.address.pkh,
          balance: 11,
          stakedBalance: 1,
          unstakedBalance: 1,
          delegate: null,
        }),
        rawAccountFixture({
          address: multisig1.address.pkh,
          balance: 22,
          stakedBalance: 1,
          unstakedBalance: 1,
          delegate: null,
        }),
        rawAccountFixture({
          address: multisig2.address.pkh,
          balance: 33,
          stakedBalance: 1,
          unstakedBalance: 1,
          delegate: null,
        }),
      ]);

      const {
        result: { current: removeAccountsDependencies },
      } = renderHook(() => useRemoveDependenciesAndMultisigs(), { store, queryClient });
      act(() => removeAccountsDependencies([account0, account1]));

      expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).toEqual({
        [multisig1.address.pkh]: {
          balance: 20,
          delegate: null,
          stakedBalance: 1,
        },
      });
    });
  });
});

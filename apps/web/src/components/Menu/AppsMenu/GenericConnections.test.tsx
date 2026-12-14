import {
  type ExtendedPeerInfo,
  NetworkType,
  type PermissionInfo,
  PermissionScope,
} from "@ecadlabs/beacon-wallet";
import { mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  WalletClient,
  addTestAccounts,
  beaconActions,
  makeStore,
  walletKit,
} from "@maroni/state";
import { formatPkh } from "@maroni/tezos";
import { type SessionTypes } from "@walletconnect/types";

import { GenericConnections } from "./GenericConnections";
import { act, render, screen, userEvent, waitFor, within } from "../../../testUtils";

// oxlint-disable-next-line typescript/no-deprecated -- Keep coverage for legacy Ghostnet requests.
const legacyGhostnet = NetworkType.GHOSTNET;

const mockDisconnectWalletConnectPeer = vi.fn();

vi.mock("@walletconnect/utils", () => ({
  getSdkError: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useDisconnectWalletConnectPeer: () => mockDisconnectWalletConnectPeer,
  walletKit: {
    core: {},
    metadata: {
      name: "AppMenu test",
      description: "Umami Wallet with WalletConnect",
      url: "https://umamiwallet.com",
      icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
    },
    getActiveSessions: vi.fn(),
    disconnectSession: vi.fn(),
  },
  createWalletKit: vi.fn(),
}));

const peersData: [ExtendedPeerInfo, ExtendedPeerInfo, ExtendedPeerInfo] = [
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

const mockWcSession = {
  topic: "wc-topic-1",
  peer: {
    metadata: {
      name: "WC dApp",
      icons: ["https://example.com/icon.png"],
    },
  },
  namespaces: {
    tezos: {
      accounts: [`tezos:mainnet:${mockMnemonicAccount(1).address.pkh}`],
      chains: ["tezos:mainnet"],
      methods: ["tezos_getAccounts", "tezos_sign"],
      events: [],
    },
  },
} as unknown as SessionTypes.Struct;

const DEC_3 = new Date(2026, 11, 3, 12).getTime();
const NOV_20 = new Date(2026, 10, 20, 12).getTime();
const connectedOn = (time: number) =>
  `Connected ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(time)}`;

const permission = (overrides: Partial<PermissionInfo>): PermissionInfo => ({
  accountIdentifier: "identifier",
  senderId: peersData[1].senderId,
  appMetadata: { senderId: peersData[1].senderId, name: "dApp-2" },
  website: "",
  address: mockMnemonicAccount(1).address.pkh,
  network: { type: NetworkType.MAINNET },
  scopes: [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
  connectedAt: DEC_3,
  ...overrides,
});

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(1), mockMnemonicAccount(2)]);
  vi.spyOn(WalletClient, "getPeers").mockResolvedValue(peersData);
  vi.spyOn(WalletClient, "getPermissions").mockResolvedValue([]);
  vi.spyOn(walletKit, "getActiveSessions").mockReturnValue({
    "wc-topic-1": mockWcSession,
  });
});

describe("<GenericConnections />", () => {
  describe("list of paired dApps", () => {
    it("shows empty list when no paired dApps", () => {
      vi.spyOn(WalletClient, "getPeers").mockResolvedValue([]);
      vi.spyOn(walletKit, "getActiveSessions").mockReturnValue({});

      render(<GenericConnections />, { store });

      expect(screen.queryByTestId("peer-row")).not.toBeInTheDocument();
    });

    it("contains dApp names", async () => {
      render(<GenericConnections />, { store });

      const peerRows = await screen.findAllByTestId("peer-row");

      expect(peerRows).toHaveLength(4);
      expect(peerRows[0]).toHaveTextContent("dApp-1");
      expect(peerRows[1]).toHaveTextContent("dApp-2");
      expect(peerRows[2]).toHaveTextContent("dApp-3");
      expect(peerRows[3]).toHaveTextContent("WC dApp");
    });

    it("shows a labelled Disconnect button for each dApp", async () => {
      render(<GenericConnections />, { store });

      const peerRows = await screen.findAllByTestId("peer-row");

      for (const [index, name] of ["dApp-1", "dApp-2", "dApp-3", "WC dApp"].entries()) {
        const disconnect = within(peerRows[index]!).getByRole("button", {
          name: `Disconnect ${name}`,
        });
        expect(disconnect).toHaveTextContent("Disconnect");
        expect(disconnect).toBeEnabled();
      }
    });

    describe("for granted connections", () => {
      it("shows the account, network, what the dApp may ask for and when it was connected", async () => {
        vi.spyOn(WalletClient, "getPermissions").mockResolvedValue([permission({})]);

        render(<GenericConnections />, { store });
        const peerRows = await screen.findAllByTestId("peer-row");

        const grant = await within(peerRows[1]!).findByTestId("dapp-grant");
        expect(within(grant).getByTestId("dapp-grant-account")).toHaveTextContent(
          `${mockMnemonicAccount(1).label} ${formatPkh(mockMnemonicAccount(1).address.pkh)}`
        );
        expect(within(grant).getByTestId("dapp-connection-network")).toHaveTextContent("Mainnet");
        expect(within(grant).getByTestId("dapp-grant-scopes")).toHaveTextContent(
          "Can ask you to approve operations and sign messages"
        );
        expect(within(grant).getByTestId("dapp-grant-connected")).toHaveTextContent(
          connectedOn(DEC_3)
        );
        expect(within(grant).queryByRole("button")).not.toBeInTheDocument();
      });

      it("shows each grant of a dApp that reconnected with another account", async () => {
        vi.spyOn(WalletClient, "getPermissions").mockResolvedValue([
          permission({
            accountIdentifier: "earlier",
            address: mockMnemonicAccount(2).address.pkh,
            scopes: [PermissionScope.SIGN],
            connectedAt: NOV_20,
          }),
          permission({ accountIdentifier: "current" }),
        ]);

        render(<GenericConnections />, { store });
        const peerRows = await screen.findAllByTestId("peer-row");

        await waitFor(() =>
          expect(within(peerRows[1]!).getAllByTestId("dapp-grant")).toHaveLength(2)
        );
        const [newest, oldest] = within(peerRows[1]!).getAllByTestId("dapp-grant");
        expect(newest).toHaveTextContent(mockMnemonicAccount(1).label);
        expect(oldest).toHaveTextContent(mockMnemonicAccount(2).label);
        expect(oldest).toHaveTextContent("Can ask you to sign messages");
        expect(oldest).toHaveTextContent(connectedOn(NOV_20));
      });

      it("removes one grant of a dApp that holds several and keeps it connected", async () => {
        const user = userEvent.setup();
        vi.spyOn(WalletClient, "removePermission").mockResolvedValue();
        vi.spyOn(WalletClient, "removePeer").mockResolvedValue();
        vi.spyOn(WalletClient, "getPermissions").mockResolvedValue([
          permission({
            accountIdentifier: "earlier",
            address: mockMnemonicAccount(2).address.pkh,
            connectedAt: NOV_20,
          }),
          permission({ accountIdentifier: "current" }),
        ]);

        render(<GenericConnections />, { store });

        const remove = await screen.findByRole("button", {
          name: `Remove ${mockMnemonicAccount(2).label} on Mainnet from dApp-2`,
        });
        await act(() => user.click(remove));

        expect(WalletClient.removePermission).toHaveBeenCalledWith(
          "earlier",
          peersData[1].senderId
        );
        expect(WalletClient.removePeer).not.toHaveBeenCalled();
      });
    });

    describe("for connections known only from Maroni's own record", () => {
      it("shows the account by its label and shortened address", async () => {
        store.dispatch(
          beaconActions.addConnection({
            dAppId: peersData[1].senderId,
            accountPkh: mockMnemonicAccount(1).address.pkh,
            networkType: NetworkType.MAINNET,
          })
        );

        render(<GenericConnections />, { store });
        const peerRows = await screen.findAllByTestId("peer-row");

        expect(within(peerRows[1]!).getByTestId("dapp-grant-account")).toHaveTextContent(
          `${mockMnemonicAccount(1).label} ${formatPkh(mockMnemonicAccount(1).address.pkh)}`
        );
        expect(within(peerRows[1]!).getByTestId("dapp-grant-scopes")).toHaveTextContent(
          "Can't ask you to approve operations or sign messages"
        );
        expect(within(peerRows[1]!).queryByTestId("dapp-grant-connected")).not.toBeInTheDocument();
      });

      it.each([
        [[PermissionScope.SIGN], "Can ask you to sign messages"],
        [[PermissionScope.OPERATION_REQUEST], "Can ask you to approve operations"],
      ])("shows only the recorded scopes %j", async (scopes, text) => {
        store.dispatch(
          beaconActions.addConnection({
            dAppId: peersData[1].senderId,
            accountPkh: mockMnemonicAccount(1).address.pkh,
            networkType: NetworkType.MAINNET,
            scopes,
          })
        );
        render(<GenericConnections />, { store });
        const peerRows = await screen.findAllByTestId("peer-row");
        expect(within(peerRows[1]!).getByTestId("dapp-grant-scopes")).toHaveTextContent(text);
      });

      it("shows the shortened address of an account the wallet no longer has", async () => {
        store.dispatch(
          beaconActions.addConnection({
            dAppId: peersData[1].senderId,
            accountPkh: mockMnemonicAccount(5).address.pkh,
            networkType: NetworkType.MAINNET,
          })
        );

        render(<GenericConnections />, { store });
        const peerRows = await screen.findAllByTestId("peer-row");

        expect(within(peerRows[1]!).getByTestId("dapp-grant-account")).toHaveTextContent(
          formatPkh(mockMnemonicAccount(5).address.pkh)
        );
      });

      it("displays the network the dApp was connected on", async () => {
        store.dispatch(
          beaconActions.addConnection({
            dAppId: peersData[2].senderId,
            accountPkh: mockMnemonicAccount(1).address.pkh,
            networkType: NetworkType.SHADOWNET,
          })
        );

        render(<GenericConnections />, { store });
        const peerRows = await screen.findAllByTestId("peer-row");

        const network = within(peerRows[2]!).getByTestId("dapp-connection-network");
        expect(network).toHaveTextContent("Shadownet");
      });
    });

    describe("for connections without any record", () => {
      it("says the dApp can't ask for anything", async () => {
        render(<GenericConnections />, { store });

        const peerRows = await screen.findAllByTestId("peer-row");

        expect(within(peerRows[0]!).queryByTestId("dapp-grant")).not.toBeInTheDocument();
        expect(peerRows[0]).toHaveTextContent(
          "Can't ask you to approve operations or sign messages"
        );
      });
    });
  });

  describe("WalletConnect peers", () => {
    beforeEach(() => {
      mockDisconnectWalletConnectPeer.mockReset();

      vi.spyOn(WalletClient, "getPeers").mockResolvedValue([]);
      vi.spyOn(walletKit, "getActiveSessions").mockReturnValue({
        "wc-topic-1": mockWcSession,
      });
    });

    it("displays the session's account, network and approved methods", async () => {
      render(<GenericConnections />, { store });

      const peerRow = await screen.findByTestId("peer-row");
      expect(peerRow).toHaveTextContent("WC dApp");

      expect(within(peerRow).getByTestId("dapp-grant-account")).toHaveTextContent(
        mockMnemonicAccount(1).label
      );
      expect(within(peerRow).getByTestId("dapp-connection-network")).toHaveTextContent("Mainnet");
      expect(within(peerRow).getByTestId("dapp-grant-scopes")).toHaveTextContent(
        "Can ask you to sign messages"
      );
      // A session records no connection time, and no verified origin.
      expect(within(peerRow).queryByTestId("dapp-grant-connected")).not.toBeInTheDocument();
      expect(within(peerRow).queryByTestId("dapp-domain")).not.toBeInTheDocument();
    });

    it("handles WalletConnect peer disconnection", async () => {
      const user = userEvent.setup();

      render(<GenericConnections />, { store });

      const disconnect = await screen.findByRole("button", { name: "Disconnect WC dApp" });
      await act(() => user.click(disconnect));

      expect(mockDisconnectWalletConnectPeer).toHaveBeenCalledWith({
        topic: "wc-topic-1",
      });
    });
  });

  describe("empty state", () => {
    it("shows empty message when no peers are connected", async () => {
      vi.spyOn(WalletClient, "getPeers").mockResolvedValue([]);
      vi.spyOn(walletKit, "getActiveSessions").mockReturnValue({});

      render(<GenericConnections />, { store });

      expect(await screen.findByTestId("beacon-peers-empty")).toBeInTheDocument();
      expect(screen.queryByTestId("peer-row")).not.toBeInTheDocument();
    });
  });

  describe("disconnecting a Beacon dApp", () => {
    beforeEach(() => {
      vi.spyOn(WalletClient, "removePeer").mockResolvedValue();
    });

    it("sends a delete request through the beacon api", async () => {
      const user = userEvent.setup();
      render(<GenericConnections />, { store });

      const disconnect = await screen.findByRole("button", { name: "Disconnect dApp-2" });
      await act(() => user.click(disconnect));

      expect(WalletClient.removePeer).toHaveBeenCalledWith(peersData[1], true);
    });

    it("removes connection from beaconSlice", async () => {
      const user = userEvent.setup();
      [
        {
          dAppId: peersData[0].senderId,
          accountPkh: mockMnemonicAccount(1).address.pkh,
          networkType: NetworkType.MAINNET,
        },
        {
          dAppId: peersData[1].senderId,
          accountPkh: mockMnemonicAccount(1).address.pkh,
          networkType: legacyGhostnet,
        },
        {
          dAppId: peersData[2].senderId,
          accountPkh: mockMnemonicAccount(2).address.pkh,
          networkType: NetworkType.CUSTOM,
        },
      ].forEach(connection => {
        store.dispatch(beaconActions.addConnection(connection));
      });
      render(<GenericConnections />, { store });

      const disconnect = await screen.findByRole("button", { name: "Disconnect dApp-2" });
      await act(() => user.click(disconnect));

      expect(store.getState().beacon).toEqual({
        [peersData[0].senderId]: {
          accountPkh: mockMnemonicAccount(1).address.pkh,
          networkType: NetworkType.MAINNET,
        },
        [peersData[2].senderId]: {
          accountPkh: mockMnemonicAccount(2).address.pkh,
          networkType: NetworkType.CUSTOM,
        },
      });
    });
  });
});

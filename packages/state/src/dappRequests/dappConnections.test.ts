import { NetworkType, type PermissionInfo, PermissionScope } from "@ecadlabs/beacon-wallet";
import { formatPkh, mockImplicitAddress } from "@maroni/tezos";
import { type SessionTypes, type Verify } from "@walletconnect/types";

import {
  type DappConnection,
  beaconDappConnection,
  beaconRequestedScopes,
  beaconUnsupportedScopesText,
  connectScopesText,
  summarizeDappConnection,
  walletConnectDappConnection,
  walletConnectRequestedScopes,
  walletConnectUnsupportedMethodsText,
} from "./dappConnections";

const current = mockImplicitAddress(0).pkh;
const earlier = mockImplicitAddress(1).pkh;
const removed = mockImplicitAddress(2).pkh;

const DEC_3 = Date.UTC(2026, 11, 3, 12);
const NOV_20 = Date.UTC(2026, 10, 20, 12);

const labels: Record<string, string> = { [current]: "Main", [earlier]: "Savings" };
const options = { accountLabel: (pkh: string) => labels[pkh], locale: "en-GB" };

const peer = { senderId: "dapp", name: "Swap", icon: "https://swap.example/icon.png" };

const permission = (overrides: Partial<PermissionInfo> = {}): PermissionInfo => ({
  accountIdentifier: "identifier-current",
  senderId: "dapp",
  appMetadata: { senderId: "dapp", name: "Swap" },
  website: "",
  address: current,
  network: { type: NetworkType.MAINNET },
  scopes: [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
  connectedAt: DEC_3,
  ...overrides,
});

const summarizeBeacon = (permissions: PermissionInfo[]) =>
  summarizeDappConnection(beaconDappConnection(peer, permissions, undefined), options);

describe("summarizeDappConnection", () => {
  it("shows a Beacon dApp with one grant", () => {
    expect(summarizeBeacon([permission()])).toEqual({
      peerId: "dapp",
      name: "Swap",
      fullName: "Swap",
      icon: "https://swap.example/icon.png",
      grants: [
        {
          key: `${current}:mainnet`,
          accountPkh: current,
          accountLabel: "Main",
          shortAddress: formatPkh(current),
          network: "Mainnet",
          scopes: "Can ask you to approve operations and sign messages",
          connected: "Connected 3 Dec 2026",
        },
      ],
      noGrants: "Can't ask you to approve operations or sign messages",
    });
  });

  it.each([
    [[PermissionScope.OPERATION_REQUEST], "Can ask you to approve operations"],
    [[PermissionScope.SIGN], "Can ask you to sign messages"],
    [[PermissionScope.ENCRYPT], "Can't ask you to approve operations or sign messages"],
  ])("says what a grant of %j lets the dApp ask for", (scopes, text) => {
    expect(summarizeBeacon([permission({ scopes })]).grants[0]?.scopes).toBe(text);
  });

  it("shows each grant of a dApp that reconnected with another account, newest first", () => {
    const summary = summarizeBeacon([
      permission({
        accountIdentifier: "identifier-earlier",
        address: earlier,
        network: { type: NetworkType.SHADOWNET },
        scopes: [PermissionScope.SIGN],
        connectedAt: NOV_20,
      }),
      permission(),
    ]);

    expect(summary.grants).toEqual([
      expect.objectContaining({
        accountLabel: "Main",
        network: "Mainnet",
        connected: "Connected 3 Dec 2026",
        accountIdentifier: "identifier-current",
      }),
      expect.objectContaining({
        accountLabel: "Savings",
        network: "Shadownet",
        scopes: "Can ask you to sign messages",
        connected: "Connected 20 Nov 2026",
        accountIdentifier: "identifier-earlier",
      }),
    ]);
  });

  it("offers no removal of a dApp's only grant: that is disconnecting it", () => {
    expect(summarizeBeacon([permission()]).grants[0]).not.toHaveProperty("accountIdentifier");
  });

  it("leaves out the date of a grant without a connection time", () => {
    expect(summarizeBeacon([permission({ connectedAt: 0 })]).grants[0]).not.toHaveProperty(
      "connected"
    );
  });

  it("shows the shortened address alone for an account the wallet no longer has", () => {
    const grant = summarizeBeacon([permission({ address: removed })]).grants[0];

    expect(grant).not.toHaveProperty("accountLabel");
    expect(grant?.shortAddress).toBe(formatPkh(removed));
  });

  it("falls back to the wallet's own record for a dApp the SDK holds no permission for", () => {
    const connection = beaconDappConnection(peer, [permission({ senderId: "another" })], {
      accountPkh: current,
      networkType: NetworkType.MAINNET,
      scopes: [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
    });

    expect(summarizeDappConnection(connection, options).grants).toEqual([
      {
        key: `${current}:mainnet`,
        accountPkh: current,
        accountLabel: "Main",
        shortAddress: formatPkh(current),
        network: "Mainnet",
        scopes: "Can ask you to approve operations and sign messages",
      },
    ]);
  });

  it.each([
    [[PermissionScope.SIGN], "Can ask you to sign messages"],
    [[PermissionScope.OPERATION_REQUEST], "Can ask you to approve operations"],
    [undefined, "Can't ask you to approve operations or sign messages"],
    [["unknown"], "Can't ask you to approve operations or sign messages"],
  ])("shows only the recorded scopes %j when the SDK entry is gone", (scopes, text) => {
    const connection = beaconDappConnection(peer, [], {
      accountPkh: current,
      networkType: NetworkType.MAINNET,
      ...(scopes === undefined ? {} : { scopes }),
    });
    expect(summarizeDappConnection(connection, options).grants[0]?.scopes).toBe(text);
  });

  it("shows a dApp without any record with no grants", () => {
    expect(summarizeDappConnection(beaconDappConnection(peer, [], undefined), options)).toEqual(
      expect.objectContaining({ grants: [] })
    );
  });

  it("shows the dApp's name as one plain line, cut to 32 characters", () => {
    const connection: DappConnection = {
      peerId: "dapp",
      name: "A‮very\nlong\u0007   name that goes on and on and on",
      grants: [],
    };

    const summary = summarizeDappConnection(connection, options);

    expect(summary.name).toBe("A very long name that goes on...");
    expect(summary.fullName).toBe("A very long name that goes on and on and on");
  });

  it("names a dApp without a name", () => {
    const summary = summarizeDappConnection({ peerId: "dapp", name: "\n\t", grants: [] }, options);

    expect(summary.name).toBe("A dApp");
  });

  it("drops an icon that is not a web or inline image address", () => {
    const summary = summarizeDappConnection(
      beaconDappConnection({ ...peer, icon: "file:///etc/passwd" }, [], undefined),
      options
    );

    expect(summary).not.toHaveProperty("icon");
  });
});

const verifyContext = (validation: Verify.Context["verified"]["validation"]): Verify.Context => ({
  verified: { origin: "https://market.example", validation, verifyUrl: "" },
});

describe("walletConnectDappConnection", () => {
  const session = {
    topic: "topic",
    peer: {
      publicKey: "key",
      metadata: {
        name: "Market",
        description: "",
        url: "https://claimed.example",
        icons: ["https://market.example/icon.png"],
      },
    },
    namespaces: {
      tezos: {
        accounts: [`tezos:mainnet:${current}`],
        methods: ["tezos_getAccounts", "tezos_sign", "tezos_send"],
        events: [],
        chains: ["tezos:mainnet"],
      },
    },
  } satisfies Pick<SessionTypes.Struct, "topic" | "namespaces" | "peer">;

  it("shows a session's account and methods, with no domain when its origin is not verified", () => {
    const summary = summarizeDappConnection(walletConnectDappConnection(session), options);

    expect(summary).toEqual({
      peerId: "topic",
      name: "Market",
      fullName: "Market",
      icon: "https://market.example/icon.png",
      grants: [
        {
          key: `${current}:mainnet`,
          accountPkh: current,
          accountLabel: "Main",
          shortAddress: formatPkh(current),
          network: "Mainnet",
          scopes: "Can ask you to approve operations and sign messages",
        },
      ],
      noGrants: "Can't ask you to approve operations or sign messages",
    });
    expect(
      summarizeDappConnection(
        walletConnectDappConnection(session, verifyContext("INVALID")),
        options
      )
    ).not.toHaveProperty("domain");
  });

  it("shows the domain WalletConnect verified", () => {
    const summary = summarizeDappConnection(
      walletConnectDappConnection(session, verifyContext("VALID")),
      options
    );

    expect(summary.domain).toBe("market.example");
  });
});

describe("connectScopesText", () => {
  it.each([
    [
      ["operation", "sign"],
      "Swap will be able to ask you to approve operations and sign messages.",
    ],
    [["operation"], "Swap will be able to ask you to approve operations."],
    [["sign"], "Swap will be able to ask you to sign messages."],
    [[], "Swap won't be able to ask you to approve operations or sign messages."],
  ] as const)("states what granting %j allows", (scopes, text) => {
    expect(connectScopesText("Swap", scopes)).toBe(text);
  });
});

describe("beaconRequestedScopes", () => {
  it("separates the scopes Maroni acts on from the ones it does not support", () => {
    const requested = beaconRequestedScopes([
      PermissionScope.SIGN,
      PermissionScope.ENCRYPT,
      PermissionScope.THRESHOLD,
    ]);

    expect(requested).toEqual({ scopes: ["sign"], unsupported: ["encrypt", "threshold"] });
    expect(beaconUnsupportedScopesText(requested.unsupported)).toBe(
      "It also asks for encrypt, threshold, which Maroni doesn't support and won't act on."
    );
    expect(beaconUnsupportedScopesText([])).toBeUndefined();
  });
});

describe("walletConnectRequestedScopes", () => {
  it("reads the Tezos methods a proposal asks for", () => {
    expect(
      walletConnectRequestedScopes({
        requiredNamespaces: {
          tezos: { chains: ["tezos:mainnet"], methods: ["tezos_sign"], events: [] },
        },
        optionalNamespaces: {
          "tezos:mainnet": { methods: ["tezos_getAccounts"], events: [] },
          eip155: { methods: ["eth_sign"], events: [] },
        },
      })
    ).toEqual({ scopes: ["sign"], unsupported: [], unsupportedRequired: false });
  });

  it("grants every supported method to a proposal that names no namespace", () => {
    expect(
      walletConnectRequestedScopes({ requiredNamespaces: {}, optionalNamespaces: {} })
    ).toEqual({ scopes: ["sign", "operation"], unsupported: [], unsupportedRequired: false });
  });

  it("says that unsupported optional methods are left out", () => {
    const requested = walletConnectRequestedScopes({
      optionalNamespaces: {
        tezos: { methods: ["tezos_send", "tezos_signExpression"], events: [] },
      },
    });

    expect(requested).toEqual({
      scopes: ["operation"],
      unsupported: ["tezos_signExpression"],
      unsupportedRequired: false,
    });
    expect(walletConnectUnsupportedMethodsText(requested)).toBe(
      "It also asks for tezos_signExpression, which Maroni doesn't support and leaves out of the connection."
    );
  });

  it("says that an unsupported required method stops the connection", () => {
    const requested = walletConnectRequestedScopes({
      requiredNamespaces: { tezos: { methods: ["tezos_signExpression"], events: [] } },
    });

    expect(walletConnectUnsupportedMethodsText(requested)).toBe(
      "It requires tezos_signExpression, which Maroni doesn't support, so the connection can't be approved."
    );
  });
});

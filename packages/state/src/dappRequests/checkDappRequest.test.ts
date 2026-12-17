import { NetworkType, type PermissionInfo, PermissionScope } from "@ecadlabs/beacon-wallet";
import { mockImplicitAddress } from "@maroni/tezos";
import { type SessionTypes } from "@walletconnect/types";

import {
  type DappGrant,
  beaconGrants,
  checkDappRequest,
  walletConnectGrants,
} from "./checkDappRequest";

const granted = mockImplicitAddress(0).pkh;
const other = mockImplicitAddress(1).pkh;

const grants: DappGrant[] = [
  { peerId: "dapp", accountPkh: granted, networkName: "mainnet", scopes: ["operation"] },
];

describe("checkDappRequest", () => {
  it("lets a granted request through", () => {
    expect(
      checkDappRequest(grants, {
        peerId: "dapp",
        accountPkh: granted,
        networkName: "mainnet",
        scope: "operation",
      })
    ).toEqual({ ok: true });
  });

  it.each([
    [
      "another account",
      { peerId: "dapp", accountPkh: other, networkName: "mainnet", scope: "operation" },
      "account",
    ],
    [
      "another network",
      { peerId: "dapp", accountPkh: granted, networkName: "ghostnet", scope: "operation" },
      "network",
    ],
    [
      "a scope that was not granted",
      { peerId: "dapp", accountPkh: granted, networkName: "mainnet", scope: "sign" },
      "scope",
    ],
    [
      "an unknown dApp",
      { peerId: "stranger", accountPkh: granted, networkName: "mainnet", scope: "operation" },
      "unknown-dapp",
    ],
  ] as const)("refuses a request for %s", (_case, request, reason) => {
    expect(checkDappRequest(grants, request)).toEqual({ ok: false, reason });
  });

  it("checks a request without a network on account and scope only", () => {
    const signGrants: DappGrant[] = [
      { peerId: "dapp", accountPkh: granted, networkName: "ghostnet", scopes: ["sign"] },
    ];

    expect(
      checkDappRequest(signGrants, { peerId: "dapp", accountPkh: granted, scope: "sign" })
    ).toEqual({
      ok: true,
    });
    expect(
      checkDappRequest(signGrants, { peerId: "dapp", accountPkh: other, scope: "sign" })
    ).toEqual({
      ok: false,
      reason: "account",
    });
    expect(
      checkDappRequest(signGrants, { peerId: "dapp", accountPkh: granted, scope: "operation" })
    ).toEqual({ ok: false, reason: "scope" });
  });

  it("passes when any of the dApp's grants covers the request", () => {
    const twoGrants: DappGrant[] = [
      ...grants,
      { peerId: "dapp", accountPkh: other, networkName: "ghostnet", scopes: ["sign"] },
    ];

    expect(
      checkDappRequest(twoGrants, {
        peerId: "dapp",
        accountPkh: other,
        networkName: "ghostnet",
        scope: "sign",
      })
    ).toEqual({ ok: true });
  });
});

const permission = (overrides: Partial<PermissionInfo> = {}): PermissionInfo => ({
  accountIdentifier: "identifier",
  senderId: "dapp",
  appMetadata: { senderId: "dapp", name: "dApp" },
  website: "",
  address: granted,
  network: { type: NetworkType.MAINNET },
  scopes: [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
  connectedAt: 0,
  ...overrides,
});

describe("beaconGrants", () => {
  it("reads account, network and scopes from the SDK's permissions", () => {
    expect(
      beaconGrants(
        [permission({ scopes: [PermissionScope.SIGN, PermissionScope.NOTIFICATION] })],
        {}
      )
    ).toEqual([{ peerId: "dapp", accountPkh: granted, networkName: "mainnet", scopes: ["sign"] }]);
  });

  it("falls back to the connection Maroni recorded for a dApp without a permission", () => {
    const result = beaconGrants([permission()], {
      dapp: { accountPkh: other, networkType: NetworkType.MAINNET },
      orphan: {
        accountPkh: other,
        networkType: NetworkType.MAINNET,
        scopes: [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
      },
    });

    expect(result).toEqual([
      {
        peerId: "dapp",
        accountPkh: granted,
        networkName: "mainnet",
        scopes: ["operation", "sign"],
      },
      {
        peerId: "orphan",
        accountPkh: other,
        networkName: "mainnet",
        scopes: ["operation", "sign"],
      },
    ]);
    expect(
      checkDappRequest(result, {
        peerId: "orphan",
        accountPkh: granted,
        networkName: "mainnet",
        scope: "operation",
      })
    ).toEqual({ ok: false, reason: "account" });
  });
  it.each([
    [PermissionScope.SIGN, "sign", "operation"],
    [PermissionScope.OPERATION_REQUEST, "operation", "sign"],
  ] as const)(
    "keeps only %s after another peer on the account loses the SDK permission",
    (scope, allowed, denied) => {
      const connections = {
        dapp: { accountPkh: granted, networkType: NetworkType.MAINNET, scopes: [scope] },
      };
      for (const permissions of [[permission({ scopes: [scope] })], []]) {
        const result = beaconGrants(permissions, connections);
        expect(
          checkDappRequest(result, {
            peerId: "dapp",
            accountPkh: granted,
            networkName: "mainnet",
            scope: allowed,
          })
        ).toEqual({ ok: true });
        expect(
          checkDappRequest(result, {
            peerId: "dapp",
            accountPkh: granted,
            networkName: "mainnet",
            scope: denied,
          })
        ).toEqual({ ok: false, reason: "scope" });
        expect(
          checkDappRequest(result, { peerId: "dapp", accountPkh: other, scope: allowed })
        ).toEqual({ ok: false, reason: "account" });
        expect(
          checkDappRequest(result, {
            peerId: "dapp",
            accountPkh: granted,
            networkName: "shadownet",
            scope: allowed,
          })
        ).toEqual({ ok: false, reason: "network" });
      }
    }
  );

  it.each([undefined, [], [PermissionScope.ENCRYPT], ["unknown"]].map(scopes => ({ scopes })))(
    "grants no fallback rights for missing or unknown scopes %j",
    ({ scopes }) => {
      const result = beaconGrants([], {
        dapp: {
          accountPkh: granted,
          networkType: NetworkType.MAINNET,
          ...(scopes === undefined ? {} : { scopes }),
        },
      });
      for (const scope of ["operation", "sign"] as const) {
        expect(checkDappRequest(result, { peerId: "dapp", accountPkh: granted, scope })).toEqual({
          ok: false,
          reason: "scope",
        });
      }
    }
  );

  it("keeps SDK scope and account grants authoritative over the stored fallback", () => {
    const result = beaconGrants([permission({ scopes: [PermissionScope.SIGN] })], {
      dapp: {
        accountPkh: other,
        networkType: NetworkType.SHADOWNET,
        scopes: [PermissionScope.OPERATION_REQUEST],
      },
    });
    expect(result).toEqual([
      { peerId: "dapp", accountPkh: granted, networkName: "mainnet", scopes: ["sign"] },
    ]);
  });

  it("does not borrow another peer's scopes on the same account", () => {
    const result = beaconGrants([], {
      dapp: {
        accountPkh: granted,
        networkType: NetworkType.MAINNET,
        scopes: [PermissionScope.SIGN],
      },
      another: {
        accountPkh: granted,
        networkType: NetworkType.MAINNET,
        scopes: [PermissionScope.OPERATION_REQUEST],
      },
    });
    expect(
      checkDappRequest(result, { peerId: "dapp", accountPkh: granted, scope: "operation" })
    ).toEqual({ ok: false, reason: "scope" });
    expect(
      checkDappRequest(result, { peerId: "another", accountPkh: granted, scope: "sign" })
    ).toEqual({ ok: false, reason: "scope" });
  });
});

describe("walletConnectGrants", () => {
  it("reads the session's approved Tezos accounts", () => {
    const session = {
      topic: "topic",
      namespaces: {
        tezos: {
          accounts: [`tezos:mainnet:${granted}`],
          methods: ["tezos_getAccounts", "tezos_sign", "tezos_send"],
          events: [],
          chains: ["tezos:mainnet"],
        },
        eip155: { accounts: ["eip155:1:0xabc"], methods: ["eth_sign"], events: [] },
      },
    } satisfies Pick<SessionTypes.Struct, "topic" | "namespaces">;

    expect(walletConnectGrants(session)).toEqual([
      {
        peerId: "topic",
        accountPkh: granted,
        networkName: "mainnet",
        scopes: ["sign", "operation"],
      },
    ]);
  });
});

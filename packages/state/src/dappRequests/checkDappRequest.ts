import type { PermissionInfo } from "@ecadlabs/beacon-wallet";
import type { SessionTypes } from "@walletconnect/types";

import type { DAppBeaconConnectionInfo } from "../slices/beacon";

/** What a dApp may ask the wallet for: approving operations or signing messages. */
export type DappRequestScope = "operation" | "sign";

/** One grant the user gave a dApp when connecting it: an account, on a network, for some scopes. */
export type DappGrant = {
  peerId: string;
  accountPkh: string;
  networkName: string;
  scopes: readonly DappRequestScope[];
};

export type DappRequest = {
  peerId: string;
  accountPkh: string;
  scope: DappRequestScope;
  // Absent for requests that carry no network, such as a Beacon sign request.
  networkName?: string;
};

export type DappRequestRefusal = "unknown-dapp" | "account" | "network" | "scope";

export type DappRequestCheck = { ok: true } | { ok: false; reason: DappRequestRefusal };

/**
 * Checks a dApp request against what the user granted that dApp when connecting it.
 *
 * The reason names the first thing that does not match, in the order dApp, account, network,
 * scope, so that it describes the request as the user would see it.
 */
export const checkDappRequest = (
  grants: readonly DappGrant[],
  request: DappRequest
): DappRequestCheck => {
  const forDapp = grants.filter(grant => grant.peerId === request.peerId);
  if (forDapp.length === 0) {
    return { ok: false, reason: "unknown-dapp" };
  }
  const forAccount = forDapp.filter(grant => grant.accountPkh === request.accountPkh);
  if (forAccount.length === 0) {
    return { ok: false, reason: "account" };
  }
  const { networkName } = request;
  const forNetwork =
    networkName === undefined
      ? forAccount
      : forAccount.filter(grant => grant.networkName === networkName);
  if (forNetwork.length === 0) {
    return { ok: false, reason: "network" };
  }
  return forNetwork.some(grant => grant.scopes.includes(request.scope))
    ? { ok: true }
    : { ok: false, reason: "scope" };
};

const BEACON_SCOPES: Record<string, DappRequestScope | undefined> = {
  operation_request: "operation",
  sign: "sign",
};

const WALLET_CONNECT_SCOPES: Record<string, DappRequestScope | undefined> = {
  tezos_send: "operation",
  tezos_sign: "sign",
};

// What Maroni's connect screen grants: it approves every scope a dApp asks for.
const ALL_SCOPES: readonly DappRequestScope[] = ["operation", "sign"];

const toScopes = (names: readonly string[], known: Record<string, DappRequestScope | undefined>) =>
  names.flatMap(name => {
    const scope = known[name];
    return scope ? [scope] : [];
  });

/** The scopes Maroni acts on among a Beacon permission's scopes. */
export const beaconScopes = (names: readonly string[]) => toScopes(names, BEACON_SCOPES);

/** The scopes Maroni acts on among WalletConnect methods. */
export const walletConnectScopes = (methods: readonly string[]) =>
  toScopes(methods, WALLET_CONNECT_SCOPES);

/** The grant one Beacon permission records. */
export const beaconPermissionGrant = (permission: PermissionInfo): DappGrant => ({
  peerId: permission.senderId,
  accountPkh: permission.address,
  networkName: permission.network.type,
  scopes: beaconScopes(permission.scopes),
});

/** The grant that stands in for a Beacon dApp that has no permission left in the SDK. */
export const recordedBeaconGrant = (
  peerId: string,
  connection: DAppBeaconConnectionInfo
): DappGrant => ({
  peerId,
  accountPkh: connection.accountPkh,
  networkName: connection.networkType,
  scopes: ALL_SCOPES,
});

/**
 * The grants of Beacon dApps.
 *
 * The SDK's permission list is the record of what was granted. The SDK deletes a permission when
 * another dApp that holds the same account on the same network is disconnected, so a connected
 * dApp can be left without one. For such a dApp the account and network Maroni recorded when it
 * was connected stand in, with the scopes the connect screen grants.
 */
export const beaconGrants = (
  permissions: readonly PermissionInfo[],
  connections: Readonly<Record<string, DAppBeaconConnectionInfo>>
): DappGrant[] => {
  const grants = permissions.map(beaconPermissionGrant);
  const withPermission = new Set(grants.map(grant => grant.peerId));
  const recorded = Object.entries(connections)
    .filter(([peerId]) => !withPermission.has(peerId))
    .map(([peerId, connection]) => recordedBeaconGrant(peerId, connection));
  return [...grants, ...recorded];
};

/** The grants of a WalletConnect session: its approved Tezos accounts ("tezos:<network>:<pkh>"). */
export const walletConnectGrants = (
  session: Pick<SessionTypes.Struct, "topic" | "namespaces">
): DappGrant[] =>
  Object.values(session.namespaces).flatMap(namespace => {
    const scopes = walletConnectScopes(namespace.methods);
    return namespace.accounts.flatMap(account => {
      const [chainNamespace, networkName, accountPkh] = account.split(":");
      return chainNamespace === "tezos" && networkName && accountPkh
        ? [{ peerId: session.topic, accountPkh, networkName, scopes }]
        : [];
    });
  });

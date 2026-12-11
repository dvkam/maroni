import type { ExtendedPeerInfo, PermissionInfo } from "@ecadlabs/beacon-wallet";
import { formatPkh } from "@maroni/tezos";
import type { ProposalTypes, SessionTypes, Verify } from "@walletconnect/types";

import type { DAppBeaconConnectionInfo } from "../slices/beacon";
import {
  type DappGrant,
  type DappRequestScope,
  beaconPermissionGrant,
  beaconScopes,
  recordedBeaconGrant,
  walletConnectGrants,
  walletConnectScopes,
} from "./checkDappRequest";
import { displayDappName, fullDappName } from "./dappName";

/** The WalletConnect methods Maroni approves for a session. */
export const WALLET_CONNECT_METHODS = ["tezos_getAccounts", "tezos_sign", "tezos_send"] as const;

export type DappConnectionGrant = DappGrant & {
  // When the user granted it, in milliseconds. Only the Beacon SDK records it.
  connectedAt?: number;
  // The Beacon SDK's key for the permission. A grant without one can only go with its dApp.
  accountIdentifier?: string;
};

/** A connected dApp and what it was granted, whatever the protocol. */
export type DappConnection = {
  peerId: string;
  // As the dApp declares it: not to be shown without displayDappName.
  name: string;
  icon?: string;
  // Only an origin the protocol vouches for.
  domain?: string;
  grants: readonly DappConnectionGrant[];
};

// Only a web or inline image address is shown; anything else the dApp declares is dropped.
const safeIcon = (icon: string | undefined): string | undefined => {
  if (!icon) {
    return undefined;
  }
  if (icon.startsWith("data:image/")) {
    return icon;
  }
  try {
    const { protocol } = new URL(icon);
    return protocol === "https:" || protocol === "http:" ? icon : undefined;
  } catch {
    return undefined;
  }
};

/**
 * A Beacon dApp with its grants: the SDK's permissions for it or, when the SDK holds none, the
 * account and network Maroni recorded when it was connected (see beaconGrants). Beacon gives no
 * address for a dApp that Maroni can vouch for, so a Beacon dApp has no domain.
 */
export const beaconDappConnection = (
  peer: Pick<ExtendedPeerInfo, "senderId" | "name" | "icon">,
  permissions: readonly PermissionInfo[],
  recorded: DAppBeaconConnectionInfo | undefined
): DappConnection => {
  const own = permissions.filter(permission => permission.senderId === peer.senderId);
  const grants: DappConnectionGrant[] =
    own.length > 0
      ? own.map(permission => ({
          ...beaconPermissionGrant(permission),
          connectedAt: permission.connectedAt,
          accountIdentifier: permission.accountIdentifier,
        }))
      : recorded
        ? [recordedBeaconGrant(peer.senderId, recorded)]
        : [];
  const icon = safeIcon(peer.icon ?? own[0]?.appMetadata.icon);
  return { peerId: peer.senderId, name: peer.name, ...(icon ? { icon } : {}), grants };
};

/** The address WalletConnect's Verify API confirmed for a dApp; its own metadata is a claim. */
export const verifiedDomain = (verifyContext: Verify.Context | undefined): string | undefined => {
  if (verifyContext?.verified.validation !== "VALID") {
    return undefined;
  }
  try {
    return new URL(verifyContext.verified.origin).host || undefined;
  } catch {
    return undefined;
  }
};

/**
 * A WalletConnect session as a connected dApp. The session keeps no verification of the dApp's
 * origin, so a domain is shown only when the caller has a verify context for it.
 */
export const walletConnectDappConnection = (
  session: Pick<SessionTypes.Struct, "topic" | "namespaces" | "peer">,
  verifyContext?: Verify.Context
): DappConnection => {
  const icon = safeIcon(session.peer.metadata.icons[0]);
  const domain = verifiedDomain(verifyContext);
  return {
    peerId: session.topic,
    name: session.peer.metadata.name,
    ...(icon ? { icon } : {}),
    ...(domain ? { domain } : {}),
    grants: walletConnectGrants(session),
  };
};

const scopesPhrase = (scopes: readonly DappRequestScope[]): string | undefined => {
  const operation = scopes.includes("operation");
  const sign = scopes.includes("sign");
  if (operation && sign) {
    return "approve operations and sign messages";
  }
  if (operation) {
    return "approve operations";
  }
  return sign ? "sign messages" : undefined;
};

const NOTHING = "approve operations or sign messages";

/** What a grant lets a dApp ask for, as the connections list says it. */
export const grantScopesText = (scopes: readonly DappRequestScope[]): string => {
  const phrase = scopesPhrase(scopes);
  return phrase ? `Can ask you to ${phrase}` : `Can't ask you to ${NOTHING}`;
};

/** What approving a connection lets the dApp ask for, as the connect screens say it. */
export const connectScopesText = (
  dappName: string,
  scopes: readonly DappRequestScope[]
): string => {
  const name = displayDappName(dappName);
  const phrase = scopesPhrase(scopes);
  return phrase
    ? `${name} will be able to ask you to ${phrase}.`
    : `${name} won't be able to ask you to ${NOTHING}.`;
};

const listOf = (names: readonly string[]) => [...new Set(names)].join(", ");

/** What a Beacon permission request asks for: the scopes Maroni acts on, and the rest. */
export const beaconRequestedScopes = (requested: readonly string[]) => ({
  scopes: beaconScopes(requested),
  unsupported: requested.filter(name => beaconScopes([name]).length === 0),
});

/**
 * The scopes a Beacon permission request asks for that Maroni does not support. The connect
 * screen grants them with the rest, and a request that needs one fails as an unknown request.
 */
export const beaconUnsupportedScopesText = (unsupported: readonly string[]): string | undefined =>
  unsupported.length === 0
    ? undefined
    : `It also asks for ${listOf(unsupported)}, which Maroni doesn't support and won't act on.`;

type ProposalNamespaces = Partial<
  Pick<ProposalTypes.Struct, "requiredNamespaces" | "optionalNamespaces">
>;

// A dApp may leave out a namespace's methods although WalletConnect's type requires them.
const tezosMethods = (namespaces: Record<string, { methods?: readonly string[] }>) =>
  Object.entries(namespaces)
    .filter(([key]) => key === "tezos" || key.startsWith("tezos:"))
    .flatMap(([, namespace]) => namespace.methods ?? []);

const isSupportedMethod = (method: string) =>
  (WALLET_CONNECT_METHODS as readonly string[]).includes(method);

/**
 * What a WalletConnect session proposal asks for, as WalletConnect's buildApprovedNamespaces
 * approves it: the requested Tezos methods Maroni supports, or all of them when the proposal
 * names no namespace at all.
 */
export const walletConnectRequestedScopes = ({
  requiredNamespaces = {},
  optionalNamespaces = {},
}: ProposalNamespaces) => {
  const required = tezosMethods(requiredNamespaces);
  const asksForNothing =
    Object.keys(requiredNamespaces).length === 0 && Object.keys(optionalNamespaces).length === 0;
  const requested = asksForNothing
    ? [...WALLET_CONNECT_METHODS]
    : [...required, ...tezosMethods(optionalNamespaces)];
  return {
    scopes: [...new Set(walletConnectScopes(requested.filter(isSupportedMethod)))],
    unsupported: [...new Set(requested.filter(method => !isSupportedMethod(method)))],
    unsupportedRequired: required.some(method => !isSupportedMethod(method)),
  };
};

/**
 * The methods a WalletConnect proposal asks for that Maroni does not support. An optional one is
 * left out of the session; a required one makes approving fail.
 */
export const walletConnectUnsupportedMethodsText = ({
  unsupported,
  unsupportedRequired,
}: {
  unsupported: readonly string[];
  unsupportedRequired: boolean;
}): string | undefined => {
  if (unsupported.length === 0) {
    return undefined;
  }
  return unsupportedRequired
    ? `It requires ${listOf(unsupported)}, which Maroni doesn't support, so the connection can't be approved.`
    : `It also asks for ${listOf(unsupported)}, which Maroni doesn't support and leaves out of the connection.`;
};

/** One grant as the connections list shows it. */
export type DappGrantSummary = {
  key: string;
  accountPkh: string;
  // The account's name in the wallet, if the wallet still has it.
  accountLabel?: string;
  shortAddress: string;
  network: string;
  scopes: string;
  // "Connected 3 Dec 2026", when the protocol recorded it.
  connected?: string;
  // Present when this grant can be removed without disconnecting the dApp.
  accountIdentifier?: string;
};

/** A connected dApp as the connections list shows it. */
export type DappConnectionSummary = {
  peerId: string;
  // One plain line, cut to a bounded length.
  name: string;
  // The same line uncut, for where the shown name is cut.
  fullName: string;
  icon?: string;
  domain?: string;
  grants: DappGrantSummary[];
  // What the list says for a dApp without any grant.
  noGrants: string;
};

const networkLabel = (networkName: string) =>
  networkName.charAt(0).toUpperCase() + networkName.slice(1).toLowerCase();

const connectedText = (connectedAt: number | undefined, locale: string | undefined) => {
  if (connectedAt === undefined || !Number.isFinite(connectedAt) || connectedAt <= 0) {
    return undefined;
  }
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(connectedAt));
  return `Connected ${date}`;
};

// Newest first; grants without a time keep their order after those with one.
const byConnectedAt = (a: DappConnectionGrant, b: DappConnectionGrant) =>
  (b.connectedAt ?? -Infinity) - (a.connectedAt ?? -Infinity) || 0;

/**
 * Turns a connected dApp into what the connections lists show, the same for both apps and both
 * protocols.
 *
 * @param accountLabel - the name the wallet gives an account, if it has the account
 * @param locale - the locale for dates; the user's own when absent
 */
export const summarizeDappConnection = (
  connection: DappConnection,
  { accountLabel, locale }: { accountLabel: (pkh: string) => string | undefined; locale?: string }
): DappConnectionSummary => {
  // A single grant goes with its dApp: removing it is disconnecting.
  const removable = connection.grants.length > 1;
  const grants = connection.grants.toSorted(byConnectedAt).map((grant): DappGrantSummary => {
    const label = accountLabel(grant.accountPkh);
    const connected = connectedText(grant.connectedAt, locale);
    return {
      key: `${grant.accountPkh}:${grant.networkName}`,
      accountPkh: grant.accountPkh,
      ...(label ? { accountLabel: label } : {}),
      shortAddress: formatPkh(grant.accountPkh),
      network: networkLabel(grant.networkName),
      scopes: grantScopesText(grant.scopes),
      ...(connected ? { connected } : {}),
      ...(removable && grant.accountIdentifier
        ? { accountIdentifier: grant.accountIdentifier }
        : {}),
    };
  });
  return {
    peerId: connection.peerId,
    name: displayDappName(connection.name),
    fullName: fullDappName(connection.name),
    ...(connection.icon ? { icon: connection.icon } : {}),
    ...(connection.domain ? { domain: connection.domain } : {}),
    grants,
    noGrants: grantScopesText([]),
  };
};

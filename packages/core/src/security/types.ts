import { type Network, type RawPkh } from "@maroni/tezos";

import { type AccountOperations } from "../AccountOperations";

export type RiskSeverity = "info" | "warn" | "critical";

export type SecurityFindingCode =
  | "UNLIMITED_OPERATOR_GRANT"
  | "TRANSIENT_OPERATOR_GRANT"
  | "FA12_APPROVE_SPENDER"
  | "BLOCKLISTED_ADDRESS"
  | "BLOCKLISTED_ORIGIN"
  | "HOMOGLYPH_ORIGIN"
  | "ADDRESS_POISONING_MATCH"
  | "PACKED_MICHELINE_PAYLOAD"
  | "OPAQUE_HEX_PAYLOAD"
  | "HIDDEN_FORMATTING_PAYLOAD"
  | "RAW_OPERATION_SIGN_PAYLOAD"
  | "SIGN_IN_SITE_MISMATCH"
  | "SIMULATION_UNAVAILABLE"
  | "UNREADABLE_CONTRACT_CALL";

export type SecurityFinding = {
  readonly code: SecurityFindingCode;
  readonly severity: RiskSeverity;
  readonly title: string;
  readonly detail: string;
  readonly relatedAddress?: string;
};

/** `clear` needs nothing from the user, `warn` shows a notice, `block_recommended` asks them to confirm. */
export type PreflightVerdict = "clear" | "warn" | "block_recommended";

export type SimulatedBalanceDelta = {
  readonly kind: "tez" | "fa1.2" | "fa2";
  readonly symbol: string;
  readonly contract?: string;
  readonly tokenId?: string;
  /** Signed, in mutez or the token's smallest unit. The network fee is not part of it. */
  readonly delta: string;
  readonly decimals: number;
};

export type PreflightReport = {
  readonly verdict: PreflightVerdict;
  /** Empty whenever the simulation did not fully succeed: never a partial list. */
  readonly balanceChanges: readonly SimulatedBalanceDelta[];
  readonly findings: readonly SecurityFinding[];
};

export type KnownAddress = { readonly pkh: RawPkh; readonly label?: string };

/** A list of known scam sites and addresses, looked up without any network request. */
export type ThreatListAdapter = {
  readonly hasAddress: (pkh: string) => boolean;
  /** True when the host name or one of its parent domains is listed. */
  readonly hasDomain: (hostname: string) => boolean;
};

export type PreflightContext = {
  readonly network: Network;
  /**
   * The address of the site that sent the request, only when the protocol vouches for it, such
   * as the origin WalletConnect verified. An address a dApp declares for itself does not belong
   * here: a scam site can declare the address of the site it imitates.
   */
  readonly originUrl?: string;
  /**
   * The user's own accounts and their address book contacts, and nothing else. Addresses the
   * user has merely received from or sent to do not belong here: anyone can send dust.
   */
  readonly trustedAddresses: readonly KnownAddress[];
  /** Recipients of the user's own past transfers. Only used to spot lookalike addresses. */
  readonly recentOutgoingAddresses?: readonly KnownAddress[];
  readonly tokenLookup: (
    contract: RawPkh,
    tokenId: string
  ) => { symbol?: string; decimals?: number } | undefined;
  /** `${contract}:${tokenId}` to the raw balance, to compare an FA1.2 allowance against. */
  readonly tokenBalances?: ReadonlyMap<string, string>;
  /** Replaces the RPC simulation. Throwing means "not available". */
  readonly simulateFn?: (
    operations: AccountOperations,
    network: Network
  ) => Promise<SimulatedBalanceDelta[]>;
  /** Defaults to the list built into the app. */
  readonly threatList?: ThreatListAdapter;
};

export type PayloadClassification =
  | {
      readonly kind: "siwt";
      readonly domain: string;
      readonly address: string;
      readonly statement?: string;
    }
  | { readonly kind: "utf8_message"; readonly text: string }
  | { readonly kind: "opaque_hex"; readonly byteLength: number };

export type PayloadPreflightReport = {
  readonly verdict: PreflightVerdict;
  readonly classification: PayloadClassification;
  readonly findings: readonly SecurityFinding[];
};

export type PreflightDisplayRow = {
  /** Stable per asset, for list rendering. */
  readonly key: string;
  readonly direction: "in" | "out";
  /** The words the row starts with; they say the direction, so the amount has no sign. */
  readonly label: "You send" | "You receive";
  /** Unsigned and scaled by the asset's decimals, for example "1.5" or "0.25". */
  readonly amount: string;
  readonly symbol: string;
  readonly contract?: string;
  readonly tokenId?: string;
};

/** What a "What changes" card shows, the same on web, desktop and mobile. */
export type PreflightDisplay = {
  readonly verdict: PreflightVerdict;
  /** The user has to tick the acknowledgement before they can sign. */
  readonly requiresAcknowledgement: boolean;
  readonly acknowledgementLabel: string;
  /** No balance rows can be shown; the reason is among the notices. */
  readonly simulationUnavailable: boolean;
  readonly rows: readonly PreflightDisplayRow[];
  /** Most severe first. */
  readonly notices: readonly SecurityFinding[];
  readonly disclosure: string;
};

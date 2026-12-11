import { readFileSync } from "node:fs";

import { type Responder, json } from "./network";
import { FIRST_ACCOUNT, FIRST_ACCOUNT_BALANCE, NEXT_ACCOUNT } from "./wallet";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));

// $0.50 per tez.
const QUOTE = fixture("tzkt/quote.json");
// Only the fields the app reads, not a recorded answer: getProtocolSettings in
// packages/tezos/src/fetch.ts and transformProtocolSettings in
// packages/state/src/queries/transforms.ts read the first five; Taquito reads the limits and the
// cost per byte to estimate an operation (RpcReadAdapter.getProtocolConstants) and the block
// delay to pace its watch for the operation's block (PollingSubscribeProvider).
const CONSTANTS = fixture("rpc/constants.json");

// The block level TzKT reports in a header of every response. The app takes the latest level
// from it instead of asking for the latest block.
const TZKT_LEVEL = { "Tzkt-Level": "11000000" };

// The fields the app selects for its accounts (packages/tzkt/src/fetch.ts, getAccountsWithLevel),
// for an account that holds only spendable tez, no tokens and nothing staked.
const firstAccountRow = {
  address: FIRST_ACCOUNT,
  balance: FIRST_ACCOUNT_BALANCE,
  delegate: null,
  stakedBalance: 0,
  unstakedBalance: 0,
  rollupBonds: 0,
  smartRollupBonds: 0,
  tokenBalancesCount: 0,
  tokenTransfersCount: 0,
};

// The lists the signed-in app asks TzKT for about its accounts, and the query parameter that
// names them. The fixture wallet has none of these: no tokens, staking, operations or history.
const EMPTY_FOR_ACCOUNT = new Map([
  // Token balances (packages/data-polling, usePollTokenBalances).
  ["/v1/tokens/balances", "account.in"],
  // Unstake requests (usePollUnstakeRequests).
  ["/v1/staking/unstake_requests", "staker.in"],
  // The first page of history, prefetched for a verified account (apps/web/src/Layout.tsx).
  ["/v1/operations/transactions", "anyof.sender.target.initiator.in"],
  ["/v1/operations/delegations", "sender.in"],
  ["/v1/operations/originations", "sender.in"],
  ["/v1/operations/staking", "sender.in"],
  ["/v1/tokens/transfers", "anyof.from.to.in"],
]);

// Lists about the whole network: active bakers (usePollBakers) and every multisig contract, which
// the app filters for its own signers (usePollMultisigs). Empty lists are enough for these flows.
const EMPTY_FOR_NETWORK = new Set(["/v1/delegates", "/v1/contracts"]);

// TzKT of the network the app starts on (packages/tezos/src/Network.ts, MAINNET). Requests about
// accounts are answered only for the wallet's own, so a request for any other address fails the test.
const tzktMainnet: Responder = url => {
  const query = url.searchParams;
  const accountParameter = EMPTY_FOR_ACCOUNT.get(url.pathname);
  if (accountParameter !== undefined) {
    return query.get(accountParameter) === FIRST_ACCOUNT
      ? json(`tzkt: no ${url.pathname.slice("/v1/".length)} for the first account`, [], TZKT_LEVEL)
      : undefined;
  }
  if (EMPTY_FOR_NETWORK.has(url.pathname)) {
    return json(`tzkt: no ${url.pathname.slice("/v1/".length)}`, [], TZKT_LEVEL);
  }
  switch (url.pathname) {
    // The import asks whether the account after the first one was ever used, to decide how many
    // accounts to restore (packages/state/src/hooks/mnemonic.ts).
    case `/v1/accounts/${NEXT_ACCOUNT}`:
      return query.get("select.fields") === "type,revealed"
        ? json("tzkt: next account is unused", { type: "empty" }, TZKT_LEVEL)
        : undefined;
    // Balance polling for the signed-in wallet (packages/data-polling, usePollAccountStates).
    case "/v1/accounts":
      return query.get("address.in") === FIRST_ACCOUNT
        ? json("tzkt: first account balance", [firstAccountRow], TZKT_LEVEL)
        : undefined;
    default:
      return undefined;
  }
};

// The USD quote goes to the TzKT SDK's default host whatever the network (packages/tzkt/src/fetch.ts,
// getTezosPriceInUSD).
const tzktQuotes: Responder = url =>
  url.pathname === "/v1/quotes/last" ? json("tzkt: tez price in USD", QUOTE) : undefined;

/** The name of the answer with the protocol constants, as the guard records it. */
export const PROTOCOL_CONSTANTS = "rpc: protocol constants";

// The mainnet RPC node (packages/tezos/src/Network.ts, MAINNET).
const rpcMainnet: Responder = url =>
  url.pathname === "/chains/main/blocks/head/context/constants"
    ? json(PROTOCOL_CONSTANTS, CONSTANTS)
    : undefined;

// The hosts of TzKT and the RPC node of mainnet, for answers a test adds.
export const MAINNET_TZKT_HOST = "api.mainnet.tzkt.io";
export const MAINNET_RPC_HOST = "rpc.tzbeta.net";

/** The hosts the web app calls on mainnet, each with the answers the suite gives. */
export const mainnetResponders = (): ReadonlyMap<string, Responder> =>
  new Map([
    [MAINNET_TZKT_HOST, tzktMainnet],
    ["api.tzkt.io", tzktQuotes],
    [MAINNET_RPC_HOST, rpcMainnet],
  ]);

/**
 * TzKT's word that the first account has revealed its key. The app asks for it only after the
 * node refused to estimate an operation, to tell an unrevealed account from any other refusal
 * (estimate and isAccountRevealed in packages/core/src/estimate.ts and packages/tezos/src/fetch.ts).
 */
export const tzktFirstAccountRevealed: Responder = url =>
  url.pathname === `/v1/accounts/${FIRST_ACCOUNT}` &&
  url.searchParams.get("select.fields") === "type,revealed"
    ? json("tzkt: first account is revealed", { type: "user", revealed: true }, TZKT_LEVEL)
    : undefined;

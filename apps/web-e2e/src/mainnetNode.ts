import { ProtocolsHash } from "@taquito/local-forging";
import { PrefixV2, b58Encode } from "@taquito/utils";

import { type Answer, type Responder, json } from "./network";
import { FIRST_ACCOUNT, FIRST_ACCOUNT_BALANCE, FIRST_ACCOUNT_PUBLIC_KEY } from "./wallet";

// What the mainnet RPC node answers when the web app prepares and sends a transfer from the
// first account. Each answer is written by hand from what the app and Taquito 25.2 read of it,
// none is recorded from a real node, and every one is about the first account only: a request
// about any other account is left unanswered and fails the test.

// The protocol the node runs. Taquito forges the operation bytes itself for the protocol the
// node names (TaquitoLocalForger), so it has to be one that @taquito/local-forging knows.
export const PROTOCOL = ProtocolsHash.PtTALLiNt;
// How the node names that protocol in the ids of its errors.
const PROTOCOL_ERROR_PREFIX = "proto.024-PtTALLiN";

// Mainnet's chain id. The toolkit that signs refuses a node that reports another chain than the
// one packages/tezos/src/Network.ts records for mainnet (makeToolkit in packages/tezos/src/helpers.ts).
const CHAIN_ID = "NetXdQprcVkpaWU";

// The level of the head when the operation is sent, as TzKT reports it in src/mainnet.ts.
const HEAD_LEVEL = 11_000_000;

// Hashes that no real block or operation has: one repeated byte each, in the node's encodings.
const fakeHash = (byte: number, prefix: PrefixV2) =>
  b58Encode(new Uint8Array(32).fill(byte), prefix);

/** The block the operation refers to as its branch. */
export const BRANCH = fakeHash(1, PrefixV2.BlockHash);
// The head when the operation is sent, and the block after it, which includes the operation.
const HEAD_AT_SENDING = fakeHash(2, PrefixV2.BlockHash);
const NEXT_BLOCK = fakeHash(3, PrefixV2.BlockHash);
/** The hash the node gives the injected operation. */
export const OPERATION_HASH = fakeHash(0, PrefixV2.OperationHash);

/** Gas the node says a transfer between two implicit accounts consumes, in milligas. */
export const TRANSFER_MILLIGAS = 100_000;

// The counter of the first account's last operation; the next one is one more.
const COUNTER = "41";

// The balance the node knows when it refuses a transfer: less than TzKT reported, as after a
// transfer made elsewhere that TzKT has not indexed yet.
const BALANCE_AT_REFUSAL = "2000000";

const CHAIN = "/chains/main";
const HEAD = `${CHAIN}/blocks/head`;
const FIRST_ACCOUNT_CONTRACT = `${HEAD}/context/contracts/${FIRST_ACCOUNT}`;

/** The names of the answers, as the guard records them for the requests they answered. */
export const NODE_ANSWERS = {
  key: "rpc: first account's key",
  account: "rpc: first account",
  branch: "rpc: branch",
  protocols: "rpc: protocols",
  mempoolFees: "rpc: mempool fees",
  chainId: "rpc: chain id",
  simulation: "rpc: simulation of the operation",
  headAtSending: "rpc: head at sending",
  preapply: "rpc: preapply of the signed operation",
  injection: "rpc: injection of the signed operation",
  blockAtSending: "rpc: block at sending, without the operation",
  nextHead: "rpc: next head",
  includingBlock: "rpc: next block, which includes the operation",
} as const;

type Content = { kind: string; source?: string; amount?: string };

const parseJson = (body: string | undefined): unknown =>
  body === undefined ? undefined : JSON.parse(body);

const isFromFirstAccount = (content: unknown): content is Content =>
  typeof content === "object" &&
  content !== null &&
  "source" in content &&
  content.source === FIRST_ACCOUNT;

// The operation contents in a simulation request ({ operation, chain_id }) or a preapply request
// ([operation]), if every one of them is from the first account.
const contentsFromFirstAccount = (operation: unknown): Content[] | undefined => {
  if (typeof operation !== "object" || operation === null || !("contents" in operation)) {
    return undefined;
  }
  const { contents } = operation;
  if (!Array.isArray(contents) || contents.length === 0) {
    return undefined;
  }
  const fromFirstAccount = contents.filter(isFromFirstAccount);
  return fromFirstAccount.length === contents.length ? fromFirstAccount : undefined;
};

// A transfer to an implicit account that exists: it uses gas and no storage. The node returns
// the contents it was given, each with its result (OperationContentsAndResultTransaction and
// OperationResultTransaction in @taquito/rpc); Taquito sums the gas of the results into the gas
// limit and the fee, and fails the estimate on a result with errors.
const applied = (content: Content) => ({
  ...content,
  metadata: {
    operation_result: { status: "applied", consumed_milligas: String(TRANSFER_MILLIGAS) },
  },
});

// The node's refusal of a transfer above the balance it knows: the balance is too low, because
// subtracting the amount would go below zero. The app words the last error for the user
// (getTezErrorMessage in packages/utils/src/ErrorContext.ts).
const refusedForBalance = (content: Content) => ({
  ...content,
  metadata: {
    operation_result: {
      status: "failed",
      errors: [
        {
          kind: "temporary",
          id: `${PROTOCOL_ERROR_PREFIX}.contract.balance_too_low`,
          contract: FIRST_ACCOUNT,
          balance: BALANCE_AT_REFUSAL,
          amount: content.amount,
        },
        {
          kind: "temporary",
          id: `${PROTOCOL_ERROR_PREFIX}.tez.subtraction_underflow`,
          amounts: [BALANCE_AT_REFUSAL, content.amount],
        },
      ],
    },
  },
});

/** How the node answers the simulation of a transfer. */
export type SimulationOutcome = "applied" | "balance too low";

/**
 * What the node answers while the app estimates a transfer from the first account, which
 * Taquito does again right before it signs (RPCEstimateProvider and PrepareProvider in
 * @taquito/taquito): `simulation` says whether the transfer goes through.
 */
export const nodePreparingTransfers =
  (simulation: SimulationOutcome = "applied"): Responder =>
  (url, request, body): Answer | undefined => {
    const method = request.method();
    const path = url.pathname;
    if (method === "POST" && path === `${HEAD}/helpers/scripts/simulate_operation`) {
      const simulated = parseJson(body);
      const chainId =
        typeof simulated === "object" && simulated !== null && "chain_id" in simulated
          ? simulated.chain_id
          : undefined;
      const contents =
        typeof simulated === "object" && simulated !== null && "operation" in simulated
          ? contentsFromFirstAccount(simulated.operation)
          : undefined;
      if (chainId !== CHAIN_ID || contents === undefined) {
        return undefined;
      }
      return json(NODE_ANSWERS.simulation, {
        contents:
          simulation === "applied" ? contents.map(applied) : contents.map(refusedForBalance),
      });
    }
    if (method !== "GET") {
      return undefined;
    }
    switch (path) {
      // The key the account revealed, so no reveal operation is added (isAccountRevealed in
      // Taquito's RpcReadAdapter).
      case `${FIRST_ACCOUNT_CONTRACT}/manager_key`:
        return json(NODE_ANSWERS.key, FIRST_ACCOUNT_PUBLIC_KEY);
      // The counter, which the operation continues (RpcReadAdapter.getCounter, which reads the
      // whole contract and its balance).
      case FIRST_ACCOUNT_CONTRACT:
        return json(NODE_ANSWERS.account, {
          balance: String(FIRST_ACCOUNT_BALANCE),
          counter: COUNTER,
        });
      // The branch of the operation (PrepareProvider.getBlockHash).
      case `${CHAIN}/blocks/head~2/hash`:
        return json(NODE_ANSWERS.branch, BRANCH);
      // The protocol the operation is prepared and forged for (PrepareProvider.getProtocolHash
      // and TaquitoLocalForger).
      case `${HEAD}/protocols`:
        return json(NODE_ANSWERS.protocols, { protocol: PROTOCOL, next_protocol: PROTOCOL });
      // The fees the node's mempool accepts, which Taquito prices the operation with
      // (feeParamsFromMempoolFilter). These are the defaults of an Octez node.
      case `${CHAIN}/mempool/filter`:
        return url.searchParams.get("include_default") === "true"
          ? json(NODE_ANSWERS.mempoolFees, {
              minimal_fees: "100",
              minimal_nanotez_per_gas_unit: ["100", "1"],
              minimal_nanotez_per_byte: ["1000", "1"],
            })
          : undefined;
      // The chain the simulation is for, and the chain the signing toolkit checks.
      case `${CHAIN}/chain_id`:
        return json(NODE_ANSWERS.chainId, CHAIN_ID);
      default:
        return undefined;
    }
  };

/**
 * What the node answers when the app sends the signed transfer: it applies it in a preapply,
 * accepts it in an injection and includes it in the block after the head, where Taquito looks
 * for it (Provider.signAndInject, sendOperations in wallet.js and WalletOperation in
 * @taquito/taquito). Nothing reaches a real node: these answers are the suite's.
 */
export const nodeAcceptingTransfers: Responder = (url, request, body) => {
  const method = request.method();
  const path = url.pathname;
  if (method === "POST") {
    switch (path) {
      case `${HEAD}/helpers/preapply/operations`: {
        const operations = parseJson(body);
        if (!Array.isArray(operations) || operations.length !== 1) {
          return undefined;
        }
        const contents = contentsFromFirstAccount(operations[0]);
        return contents === undefined
          ? undefined
          : json(NODE_ANSWERS.preapply, [{ contents: contents.map(applied) }]);
      }
      // The body is the signed operation in hex, which the tests check.
      case "/injection/operation":
        return typeof parseJson(body) === "string"
          ? json(NODE_ANSWERS.injection, OPERATION_HASH)
          : undefined;
      default:
        return undefined;
    }
  }
  if (method !== "GET") {
    return undefined;
  }
  switch (path) {
    // The level from which Taquito watches for the operation (sendOperations).
    case `${HEAD}/header`:
      return json(NODE_ANSWERS.headAtSending, { level: HEAD_LEVEL });
    // That block, which Taquito looks at first; the operation is not in it yet.
    case `${CHAIN}/blocks/${HEAD_LEVEL}`:
      return json(NODE_ANSWERS.blockAtSending, {
        hash: HEAD_AT_SENDING,
        header: { level: HEAD_LEVEL },
        operations: [[], [], [], []],
      });
    // The head Taquito polls next (PollingSubscribeProvider), and that block, which includes the
    // operation among the manager operations. Taquito reads no more than its hash, so it stops
    // watching.
    case `${HEAD}/hash`:
      return json(NODE_ANSWERS.nextHead, NEXT_BLOCK);
    case `${CHAIN}/blocks/${NEXT_BLOCK}`:
      return json(NODE_ANSWERS.includingBlock, {
        hash: NEXT_BLOCK,
        header: { level: HEAD_LEVEL + 1, predecessor: HEAD_AT_SENDING },
        operations: [[], [], [], [{ hash: OPERATION_HASH }]],
      });
    default:
      return undefined;
  }
};

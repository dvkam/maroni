import { type MichelsonV1Expression, type TransactionOperationParameter } from "@taquito/rpc";
import { MANAGER_LAMBDA } from "@taquito/taquito";
import { type ContractAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import {
  type ApproveOrExecute,
  type ContractCall,
  type FA12Transfer,
  FA12_TRANSFER_ARG_TYPES,
  type FA2Transfer,
  FA2_TRANSFER_ARG_TYPES,
  type Operation,
  makeFA12TransactionParameter,
  makeFA2TransactionParameter,
} from "./Operation";

// Multisig lambdas need Taquito's MANAGER_LAMBDA. They live apart from ./Operation so that code which
// only needs the operation types and helpers (activity tiles, for example) does not load Taquito.
const LAMBDA_HEADER: MichelsonV1Expression[] = [
  { prim: "DROP" },
  { prim: "NIL", args: [{ prim: "operation" }] },
];

export const makeMultisigApproveOrExecuteOperation = (
  contract: ContractAddress,
  entrypoint: ApproveOrExecute,
  operationId: string
): ContractCall =>
  makeContractCallOperation(contract, entrypoint, {
    int: operationId,
  });

// Wraps the `proposableOperation` in a `ContractCall` to make proposal for a multisig contract.
// Note that the `proposedOperations` excludes `ContractOrigination` and `ContractCall` operations.
export const makeMultisigProposeOperation = (
  contract: ContractAddress,
  proposedOperations: Operation[]
): ContractCall => {
  const lambdaActions = toBatchLambda(proposedOperations);
  return makeContractCallOperation(contract, "propose", lambdaActions);
};

const makeContractCallOperation = (
  contract: ContractAddress,
  entrypoint: string,
  args: MichelsonV1Expression,
  amount = "0" // Most of the time, we don't need to send any tez on contract calls
): ContractCall => ({
  type: "contract_call",
  contract,
  entrypoint,
  args,
  amount,
});

const isDeepEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => isDeepEqual(item, b[index]))
    );
  }
  const entriesA = Object.entries(a);
  const entriesB = Object.entries(b);
  if (entriesA.length !== entriesB.length) {
    return false;
  }
  return entriesA.every(
    ([key, value]) => Object.hasOwn(b, key) && isDeepEqual(value, Reflect.get(b, key))
  );
};

const toMichelsonArray = (items: unknown[]): MichelsonV1Expression[] =>
  items.filter((item): item is MichelsonV1Expression => typeof item === "object" && item !== null);

export const headlessLambda = (lambda: MichelsonV1Expression[]): MichelsonV1Expression[] => {
  if (isDeepEqual(lambda.slice(0, 2), LAMBDA_HEADER)) {
    return lambda.slice(2);
  }
  return lambda;
};

export const toLambda = (operation: Operation): MichelsonV1Expression[] => {
  switch (operation.type) {
    case "tez":
      switch (operation.recipient.type) {
        case "implicit":
          return toMichelsonArray(
            MANAGER_LAMBDA.transferImplicit(operation.recipient.pkh, Number(operation.amount))
          );
        case "contract":
          return toMichelsonArray(
            MANAGER_LAMBDA.transferToContract(operation.recipient.pkh, Number(operation.amount))
          );
        case "smart_rollup":
        default:
          throw new CustomError(`${operation.recipient.type} is not supported yet`);
      }
    case "fa1.2":
      return contractLambda(
        operation,
        FA12_TRANSFER_ARG_TYPES,
        makeFA12TransactionParameter(operation)
      );
    case "fa2": {
      return contractLambda(
        operation,
        FA2_TRANSFER_ARG_TYPES,
        makeFA2TransactionParameter(operation)
      );
    }
    case "delegation":
      return toMichelsonArray(MANAGER_LAMBDA.setDelegate(operation.recipient.pkh));
    case "undelegation":
      return toMichelsonArray(MANAGER_LAMBDA.removeDelegate());
    case "contract_origination":
    case "contract_call":
    case "stake":
    case "unstake":
    case "finalize_unstake":
      throw new CustomError(`${operation.type} is not supported yet`);
    default: {
      const exhaustive: never = operation;
      throw new CustomError(`Unsupported operation: ${String(exhaustive)}`);
    }
  }
};

/**
 *
 * @param operations - List of JSON operations
 * @param network - Network is needed for fetching contract parameter elements in lambda
 * @returns Lambda in MichelsonJSON (=Micheline) format
 */

export const toBatchLambda = (operations: Operation[]) => {
  const opsLambdas = operations.map(toLambda).flatMap(headlessLambda);

  return [...LAMBDA_HEADER, ...opsLambdas];
};

const contractLambda = (
  operation: FA12Transfer | FA2Transfer,
  argTypes: MichelsonV1Expression,
  transactionParameter: TransactionOperationParameter
) => [
  ...LAMBDA_HEADER,
  {
    prim: "PUSH",
    args: [
      { prim: "address" },
      { string: operation.contract.pkh + "%" + transactionParameter.entrypoint },
    ],
  },
  {
    prim: "CONTRACT",
    args: [argTypes],
  },
  // If contract is not valid then fail and rollback the whole transaction
  [{ prim: "IF_NONE", args: [[{ prim: "UNIT" }, { prim: "FAILWITH" }], []] }],
  { prim: "PUSH", args: [{ prim: "mutez" }, { int: "0" }] },
  { prim: "PUSH", args: [argTypes, transactionParameter.value] },
  { prim: "TRANSFER_TOKENS" },
  { prim: "CONS" },
];

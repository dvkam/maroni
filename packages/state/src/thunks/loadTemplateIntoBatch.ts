import {
  type Account,
  type ImplicitAccount,
  type Operation,
  hasUsableTokenDecimals,
  makeAccountOperations,
  toLambda,
} from "@maroni/core";
import { type Address, type Network } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { type TokenLookup } from "../hooks/tokens";
import { batchesActions } from "../slices/batches";
import { type MaroniThunk } from "../store";

// A template remembers the operations of the account it was saved from. Loaded for another
// account, the operations that name their sender have to name the new one.
const withSender = (operation: Operation, sender: Address): Operation =>
  "sender" in operation ? { ...operation, sender } : operation;

// The batch page cannot show contract calls and originations yet.
const isShownInBatch = (operation: Operation): boolean =>
  operation.type !== "contract_call" && operation.type !== "contract_origination";

// A multisig signs its batch as one proposal, which is built by turning every operation into a
// lambda. An operation that cannot be turned into one keeps the whole batch from being signed.
const canBeProposed = (operation: Operation): boolean => {
  try {
    toLambda(operation);
    return true;
  } catch {
    return false;
  }
};

/**
 * Adds the operations of a saved template to `sender`'s batch on `network`.
 *
 * They are added as they are, without asking the node first: a template is loaded to be
 * looked at and adjusted, and the batch is checked when it is dry-run or signed. A template
 * the batch could not show or sign as a whole is refused, and nothing is added.
 */
export const loadTemplateIntoBatch =
  ({
    id,
    sender,
    signer,
    network,
    getToken,
  }: {
    id: string;
    sender: Account;
    signer: ImplicitAccount;
    network: Network;
    getToken: TokenLookup;
  }): MaroniThunk<void> =>
  (dispatch, getState) => {
    const template = getState().batchTemplates[network.name]?.find(saved => saved.id === id);
    if (template === undefined) {
      throw new CustomError("This template no longer exists.");
    }
    if (template.operations.length === 0) {
      throw new CustomError(
        "This template has nothing in it. Delete it and save a new one from a batch."
      );
    }
    const operations = template.operations.map(operation => withSender(operation, sender.address));
    if (!operations.every(isShownInBatch)) {
      throw new CustomError(
        "This template has a contract call or a contract origination, which a batch cannot hold yet. Save a template without them and load that one."
      );
    }
    if (sender.type === "multisig" && !operations.every(canBeProposed)) {
      throw new CustomError(
        "A multisig account cannot propose some of the operations in this template. Load it into a regular account instead."
      );
    }
    for (const operation of operations) {
      if (operation.type !== "fa1.2" && operation.type !== "fa2") {
        continue;
      }
      const token = getToken(operation.contract.pkh, operation.tokenId);
      if (token === undefined || (token.type !== "nft" && !hasUsableTokenDecimals(token))) {
        throw new CustomError(
          "Maroni could not verify the token amount. Try again after the token details load."
        );
      }
    }
    dispatch(
      batchesActions.add({ operations: makeAccountOperations(sender, signer, operations), network })
    );
  };

import {
  type Account,
  type ImplicitAccount,
  type Operation,
  makeAccountOperations,
} from "@maroni/core";
import { type Address, type Network } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { batchesActions } from "../slices/batches";
import { type MaroniThunk } from "../store";

// A template remembers the operations of the account it was saved from. Loaded for another
// account, the operations that name their sender have to name the new one.
const withSender = (operation: Operation, sender: Address): Operation =>
  "sender" in operation ? { ...operation, sender } : operation;

/**
 * Adds the operations of a saved template to `sender`'s batch on `network`.
 *
 * They are added as they are, without asking the node first: a template is loaded to be
 * looked at and adjusted, and the batch is checked when it is dry-run or signed.
 */
export const loadTemplateIntoBatch =
  ({
    id,
    sender,
    signer,
    network,
  }: {
    id: string;
    sender: Account;
    signer: ImplicitAccount;
    network: Network;
  }): MaroniThunk<void> =>
  (dispatch, getState) => {
    const template = getState().batchTemplates[network.name]?.find(saved => saved.id === id);
    if (template === undefined) {
      throw new CustomError("This template no longer exists.");
    }
    const operations = template.operations.map(operation => withSender(operation, sender.address));
    dispatch(
      batchesActions.add({ operations: makeAccountOperations(sender, signer, operations), network })
    );
  };

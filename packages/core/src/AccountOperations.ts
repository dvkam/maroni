import { type Estimation, type Network } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { BigNumber } from "bignumber.js";

import { type Account, type ImplicitAccount, type MultisigAccount } from "./Account";
import { type Operation } from "./Operation";

type ProposalOperations = {
  type: "proposal";
  operations: Operation[];
  sender: MultisigAccount;
  signer: ImplicitAccount;
};

export type ImplicitOperations = {
  type: "implicit";
  operations: Operation[];
  sender: ImplicitAccount;
  signer: ImplicitAccount; // must be the same as sender
};

export type AccountOperations = ProposalOperations | ImplicitOperations;
export type EstimatedAccountOperations = AccountOperations & {
  // The network the estimates were made on. Fees, counters and even what an address means
  // differ between networks, so the operations are signed and sent on this one only.
  network: Network;
  estimates: Estimation[];
  // for some operations taquito automatically adds a reveal operation
  // and returns it as the first estimate
  revealEstimate?: Estimation;
};

export const totalFee = (estimates: Estimation[]): number =>
  estimates
    .map(estimate => estimate.fee)
    .reduce((acc, curr) => acc.plus(curr), BigNumber(0))
    .toNumber();

export const makeAccountOperations = (
  sender: Account,
  signer: ImplicitAccount,
  operations: Operation[]
): AccountOperations => {
  switch (sender.type) {
    case "ledger":
    case "mnemonic":
    case "social":
    case "secret_key":
      if (sender.address.pkh !== signer.address.pkh) {
        throw new CustomError("Sender and Signer must be the same");
      }
      return {
        type: "implicit",
        operations,
        signer: sender,
        sender,
      };

    case "multisig":
      return {
        type: "proposal",
        operations,
        sender,
        signer,
      };
    default: {
      const exhaustive: never = sender;
      throw new CustomError(`Unsupported sender type: ${String(exhaustive)}`);
    }
  }
};

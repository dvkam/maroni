import {
  type Operation,
  type Token,
  tokenNameSafe,
  tokenPrettyAmount,
  tokenSymbolSafe,
} from "@maroni/core";
import { type RawPkh, formatPkh, prettyTezAmount } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { useGetBaker } from "./assets";
import { useGetContactName } from "./contacts";
import { useGetOwnedAccountSafe } from "./getAccountData";
import { useGetToken } from "./tokens";

type Lookups = {
  /** What a person knows the address by: an account, contact or baker name, or the address. */
  nameOf: (pkh: RawPkh) => string;
  getToken: (contract: RawPkh, tokenId: string) => Token | undefined;
};

// Token metadata comes from the indexer, and decimals that cannot be applied make the amount
// unreadable rather than the row.
const tokenAmount = (amount: string, token: Token | undefined): string | undefined => {
  if (token === undefined) {
    return undefined;
  }
  try {
    return token.type === "nft"
      ? `${amount} × ${tokenNameSafe(token)}`
      : `${tokenPrettyAmount(amount, token)} ${tokenSymbolSafe(token)}`;
  } catch {
    return undefined;
  }
};

/** Says in plain words what an operation of a batch does. */
export const describeOperation = (operation: Operation, { nameOf, getToken }: Lookups): string => {
  switch (operation.type) {
    case "tez":
      return `Send ${prettyTezAmount(operation.amount)} to ${nameOf(operation.recipient.pkh)}`;
    case "fa1.2":
    case "fa2": {
      const { contract, tokenId, amount, recipient } = operation;
      const asset =
        tokenAmount(amount, getToken(contract.pkh, tokenId)) ??
        `${amount} of token ${tokenId} at ${formatPkh(contract.pkh)}`;
      return `Send ${asset} to ${nameOf(recipient.pkh)}`;
    }
    case "delegation":
      return `Delegate to ${nameOf(operation.recipient.pkh)}`;
    case "undelegation":
      return "End delegation";
    case "stake":
      return `Stake ${prettyTezAmount(operation.amount)}`;
    case "unstake":
      return `Unstake ${prettyTezAmount(operation.amount)}`;
    case "finalize_unstake":
      return "Finalize unstaked tez";
    case "contract_call": {
      const amount = new BigNumber(operation.amount);
      const withTez = amount.isGreaterThan(0) ? ` with ${prettyTezAmount(amount)}` : "";
      return `Call ${operation.entrypoint} on ${nameOf(operation.contract.pkh)}${withTez}`;
    }
    case "contract_origination":
      return "Create a contract";
    // A batch is read back from storage, which an older or newer Maroni may have written.
    default:
      return "An operation Maroni cannot describe";
  }
};

/**
 * Describes the operations of a batch with the names this wallet knows. An address it does not
 * know is shortened, or kept whole where it is about to be signed.
 */
export const useDescribeOperation = ({
  fullAddresses = false,
}: { fullAddresses?: boolean } = {}) => {
  const getAccount = useGetOwnedAccountSafe();
  const getContactName = useGetContactName();
  const getBaker = useGetBaker();
  const getToken = useGetToken();

  const nameOf = (pkh: RawPkh): string =>
    getAccount(pkh)?.label ??
    getContactName(pkh) ??
    getBaker(pkh)?.name ??
    (fullAddresses ? pkh : formatPkh(pkh));

  return (operation: Operation) => describeOperation(operation, { nameOf, getToken });
};

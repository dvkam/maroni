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
  /** Keep every token unit in a signing review, without changing ordinary formatting. */
  exactAmounts?: boolean;
  /** Keep a token contract's address whole, as on a page that signs it. */
  fullAddresses?: boolean;
};

// Bound untrusted metadata so a precision cannot create an unbounded string.
const MAX_EXACT_TOKEN_DECIMALS = 1000;

const exactTokenAmount = (amount: string, token: Token): string | undefined => {
  const decimals = token.metadata?.decimals;
  if (decimals === undefined || !/^\d+$/.test(decimals) || !/^\d+$/.test(amount)) {
    return undefined;
  }
  const precision = Number(decimals);
  if (!Number.isSafeInteger(precision) || precision > MAX_EXACT_TOKEN_DECIMALS) {
    return undefined;
  }
  return BigNumber(amount).shiftedBy(-precision).toFormat(precision, {
    decimalSeparator: ".",
    groupSeparator: ",",
    groupSize: 3,
  });
};

// Token metadata comes from the indexer, and decimals that cannot be applied make the amount
// unreadable rather than the row.
const tokenAmount = (
  amount: string,
  token: Token | undefined,
  exactAmounts: boolean
): string | undefined => {
  if (token === undefined) {
    return undefined;
  }
  try {
    if (token.type === "nft") {
      return `${amount} × ${tokenNameSafe(token)}`;
    }
    const quantity = exactAmounts
      ? exactTokenAmount(amount, token)
      : tokenPrettyAmount(amount, token);
    return quantity === undefined ? undefined : `${quantity} ${tokenSymbolSafe(token)}`;
  } catch {
    return undefined;
  }
};

/** Says in plain words what an operation of a batch does. */
export const describeOperation = (
  operation: Operation,
  { nameOf, getToken, exactAmounts = false, fullAddresses = false }: Lookups
): string => {
  switch (operation.type) {
    case "tez":
      return `Send ${prettyTezAmount(operation.amount)} to ${nameOf(operation.recipient.pkh)}`;
    case "fa1.2":
    case "fa2": {
      const { contract, tokenId, amount, recipient } = operation;
      const at = fullAddresses ? contract.pkh : formatPkh(contract.pkh);
      const asset =
        tokenAmount(amount, getToken(contract.pkh, tokenId), exactAmounts) ??
        `${amount}${exactAmounts ? " smallest units" : ""} of token ${tokenId} at ${at}`;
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
  exactAmounts = false,
}: { fullAddresses?: boolean; exactAmounts?: boolean } = {}) => {
  const getAccount = useGetOwnedAccountSafe();
  const getContactName = useGetContactName();
  const getBaker = useGetBaker();
  const getToken = useGetToken();

  const nameOf = (pkh: RawPkh): string =>
    getAccount(pkh)?.label ??
    getContactName(pkh) ??
    getBaker(pkh)?.name ??
    (fullAddresses ? pkh : formatPkh(pkh));

  return (operation: Operation) =>
    describeOperation(operation, { nameOf, getToken, exactAmounts, fullAddresses });
};

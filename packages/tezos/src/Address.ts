import { ValidationResult, validateAddress } from "@taquito/utils";
import { CustomError } from "@maroni/utils";

import {
  type Address,
  type ContractAddress,
  type ImplicitAddress,
  type SmartRollupAddress,
} from "./types";

export const parsePkh = (pkh: string): Address => {
  if (isValidContractPkh(pkh)) {
    return parseContractPkh(pkh);
  }
  if (isValidImplicitPkh(pkh)) {
    return parseImplicitPkh(pkh);
  }
  if (isValidSmartRollupPkh(pkh)) {
    return parseSmartRollupPkh(pkh);
  }
  throw new CustomError(`Cannot parse address type: ${pkh}`);
};

export const isAddressValid = (pkh: string) => validateAddress(pkh) === ValidationResult.VALID;

export const isValidContractPkh = (pkh: string) => isAddressValid(pkh) && /^KT1\w+/.test(pkh);

export type AddressSchemeBadge = {
  label: string;
  kind: "bls" | "post_quantum";
};

export const isValidImplicitPkh = (pkh: string) => isAddressValid(pkh) && /^tz[1-5]\w+/.test(pkh);

export const isTz4Address = (pkh: string): boolean =>
  isValidImplicitPkh(pkh) && pkh.startsWith("tz4");

export const isTz5Address = (pkh: string): boolean =>
  isValidImplicitPkh(pkh) && pkh.startsWith("tz5");

export const getAddressSchemeBadge = (pkh: string): AddressSchemeBadge | null => {
  if (pkh.startsWith("tz4")) {
    return { label: "BLS", kind: "bls" };
  }
  if (pkh.startsWith("tz5")) {
    return { label: "Post-Quantum, Testnet", kind: "post_quantum" };
  }
  return null;
};

export const isValidSmartRollupPkh = (pkh: string) => isAddressValid(pkh) && /^sr1\w+/.test(pkh);

export const parseContractPkh = (pkh: string): ContractAddress => {
  if (isValidContractPkh(pkh)) {
    return { type: "contract", pkh };
  }
  throw new CustomError(`Invalid contract address: ${pkh}`);
};

export const parseImplicitPkh = (pkh: string): ImplicitAddress => {
  if (isValidImplicitPkh(pkh)) {
    return { type: "implicit", pkh };
  }
  throw new CustomError(`Invalid implicit address: ${pkh}`);
};

export const parseSmartRollupPkh = (pkh: string): SmartRollupAddress => {
  if (isValidSmartRollupPkh(pkh)) {
    return { type: "smart_rollup", pkh };
  }
  throw new CustomError(`Invalid smart rollup address: ${pkh}`);
};

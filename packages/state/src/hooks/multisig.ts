import { type MultisigAccount } from "@maroni/core";
import {
  type Multisig,
  type MultisigOperation,
  type MultisigPendingOperations,
} from "@maroni/multisig";
import { useMemo } from "react";

import { useSelectedNetwork } from "./network";
import { useAppSelector } from "./useAppSelector";
import { queryKeys, useQueryCacheData } from "../queries";

const EMPTY_MULTISIGS: Multisig[] = [];
const EMPTY_PENDING_OPERATIONS: MultisigPendingOperations = {};

export const useMultisigAccounts = (): MultisigAccount[] => {
  const network = useSelectedNetwork();
  const labelsMap = useAppSelector(s => s.multisigs.labelsMap);
  const data = useQueryCacheData<Multisig[]>(queryKeys.multisigs(network));
  const multisigs = data ?? EMPTY_MULTISIGS;

  return useMemo(
    () =>
      multisigs.map((multisig, i) => ({
        ...multisig,
        label: labelsMap[multisig.address.pkh] ?? `Multisig Account ${i}`,
        type: "multisig" as const,
      })),
    [multisigs, labelsMap]
  );
};

export const useGetPendingMultisigOperations = (): ((account: Multisig) => MultisigOperation[]) => {
  const network = useSelectedNetwork();
  const data = useQueryCacheData<MultisigPendingOperations>(queryKeys.pendingOperations(network));
  const pendingOperations = data ?? EMPTY_PENDING_OPERATIONS;

  return (account: Multisig) => {
    const pendings = pendingOperations[account.pendingOperationsBigmapId] ?? [];
    const sorted = [...pendings];
    sorted.sort((a, b) => Number(b.id) - Number(a.id));
    return sorted;
  };
};

import { skipToken, useQuery } from "@tanstack/react-query";
import { type MultisigAccount } from "@umami/core";
import {
  type Multisig,
  type MultisigOperation,
  type MultisigPendingOperations,
} from "@umami/multisig";
import { useMemo } from "react";

import { useSelectedNetwork } from "./network";
import { useAppSelector } from "./useAppSelector";
import { queryKeys } from "../queries";

const EMPTY_MULTISIGS: Multisig[] = [];
const EMPTY_PENDING_OPERATIONS: MultisigPendingOperations = {};

export const useMultisigAccounts = (): MultisigAccount[] => {
  const network = useSelectedNetwork();
  const labelsMap = useAppSelector(s => s.multisigs.labelsMap);
  const { data } = useQuery<Multisig[]>({
    queryKey: queryKeys.multisigs(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  const multisigs = data ?? EMPTY_MULTISIGS;

  return useMemo(
    () =>
      multisigs.map((multisig, i) => ({
        ...multisig,
        label: labelsMap[multisig.address.pkh] || `Multisig Account ${i}`,
        type: "multisig" as const,
      })),
    [multisigs, labelsMap]
  );
};

export const useGetPendingMultisigOperations = (): ((account: Multisig) => MultisigOperation[]) => {
  const network = useSelectedNetwork();
  const { data } = useQuery<MultisigPendingOperations>({
    queryKey: queryKeys.pendingOperations(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  const pendingOperations = data ?? EMPTY_PENDING_OPERATIONS;

  return (account: Multisig) => {
    const pendings = pendingOperations[account.pendingOperationsBigmapId] ?? [];
    return [...pendings].sort((a, b) => Number(b.id) - Number(a.id));
  };
};

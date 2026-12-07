import { type InfiniteData, type QueryClient } from "@tanstack/react-query";
import {
  type Delegate,
  type EstimatedAccountOperations,
  type Operation,
  totalFee,
} from "@maroni/core";
import { type Network, type RawPkh } from "@maroni/tezos";
import { type TzktAlias, type TzktCombinedOperation } from "@maroni/tzkt";

import { refetchAllPolling } from "./cacheHelpers";
import { queryKeys } from "./queryKeys";
import { type AccountStatesMap, type AccountTokenBalancesMap, type BlockInfo } from "./transforms";

let optimisticIdSequence = 0;

const nextOptimisticId = (): number => {
  optimisticIdSequence += 1;
  return -(Date.now() * 1000 + (optimisticIdSequence % 1000));
};

export const isOptimisticOperation = (operation: TzktCombinedOperation): boolean =>
  operation.id < 0;

export const reconcileOptimisticOperations = (
  operations: TzktCombinedOperation[]
): TzktCombinedOperation[] => {
  const confirmedHashes = new Set<string>();
  for (const op of operations) {
    if (!isOptimisticOperation(op) && "hash" in op && op.hash) {
      confirmedHashes.add(op.hash);
    }
  }

  const optimistic: TzktCombinedOperation[] = [];
  const confirmed: TzktCombinedOperation[] = [];

  for (const op of operations) {
    if (isOptimisticOperation(op)) {
      if (!("hash" in op) || !confirmedHashes.has(op.hash)) {
        optimistic.push(op);
      }
    } else {
      confirmed.push(op);
    }
  }

  optimistic.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  confirmed.sort((a, b) => (a.id < b.id ? 1 : -1));

  return [...optimistic, ...confirmed];
};

const parseMutez = (amount: string): number => {
  const parsed = Number(amount);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const subtractBigIntClamped = (current: string, delta: string): string => {
  try {
    const result = BigInt(current) - BigInt(delta);
    return (result > 0n ? result : 0n).toString();
  } catch {
    return current;
  }
};

const addBigIntSafe = (current: string, delta: string): string => {
  try {
    return (BigInt(current) + BigInt(delta)).toString();
  } catch {
    return current;
  }
};

const buildOptimisticOperation = ({
  op,
  senderPkh,
  opHash,
  level,
  timestamp,
  fee,
  currentDelegate,
  bakerAlias,
}: {
  op: Operation;
  senderPkh: RawPkh;
  opHash: string;
  level: number;
  timestamp: string;
  fee: number | undefined;
  currentDelegate: TzktAlias | null;
  bakerAlias: string | undefined;
}): TzktCombinedOperation | null => {
  const common = {
    id: nextOptimisticId(),
    level,
    hash: opHash,
    counter: 0,
    status: "applied" as const,
    sender: { address: senderPkh },
    timestamp,
    ...(fee !== undefined ? { bakerFee: fee } : {}),
  };

  switch (op.type) {
    case "tez":
      return {
        ...common,
        type: "transaction",
        target: { address: op.recipient.pkh },
        amount: parseMutez(op.amount),
      };
    case "delegation":
      return {
        ...common,
        type: "delegation",
        newDelegate: {
          address: op.recipient.pkh,
          ...(bakerAlias ? { alias: bakerAlias } : {}),
        },
        amount: 0,
      };
    case "undelegation":
      return {
        ...common,
        type: "delegation",
        newDelegate: null,
        amount: 0,
      };
    case "stake":
      return {
        ...common,
        type: "stake",
        amount: parseMutez(op.amount),
        baker: currentDelegate ?? { address: senderPkh },
      };
    case "unstake":
      return {
        ...common,
        type: "unstake",
        amount: parseMutez(op.amount),
        baker: currentDelegate ?? { address: senderPkh },
      };
    case "finalize_unstake":
      return {
        ...common,
        type: "finalize",
        amount: 0,
      };
    case "contract_call":
      return {
        ...common,
        type: "transaction",
        target: { address: op.contract.pkh },
        amount: parseMutez(op.amount),
        parameter: { entrypoint: op.entrypoint },
      };
    case "fa1.2":
    case "fa2":
    case "contract_origination":
    default:
      return null;
  }
};

export const applyOptimisticOperations = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  estimatedOperations: EstimatedAccountOperations,
  opHash: string,
  options?: { triggerRefetch?: boolean; refetchDelayMs?: number }
): (() => void) => {
  // Multisig proposals only register a proposal on-chain rather than executing the underlying transfer
  if (estimatedOperations.type === "proposal") {
    if (options?.triggerRefetch !== false) {
      refetchAllPolling(queryClient);
    }
    return () => {};
  }

  const senderPkh = estimatedOperations.sender.address.pkh;
  const signerPkh = estimatedOperations.signer.address.pkh;
  const fee = totalFee(estimatedOperations.estimates);

  const accountStatesKey = queryKeys.accountStates(network);
  const tokenBalancesKey = queryKeys.tokenBalances(network);
  const prevAccountStates = queryClient.getQueryData<AccountStatesMap>(accountStatesKey);
  const prevTokenBalances = queryClient.getQueryData<AccountTokenBalancesMap>(tokenBalancesKey);
  const prevOperationsQueries = queryClient.getQueriesData<InfiniteData<TzktCombinedOperation[]>>({
    queryKey: ["operations", network.name],
  });

  const bakers = queryClient.getQueryData<Delegate[]>(queryKeys.bakers(network));
  const findBakerAlias = (pkh: RawPkh): string | undefined =>
    bakers?.find(baker => baker.address === pkh)?.name;

  const currentSenderDelegate = prevAccountStates?.[senderPkh]?.delegate ?? null;

  // 1. Optimistically update account balances, delegation, and staked balance
  if (prevAccountStates) {
    const nextStates: AccountStatesMap = { ...prevAccountStates };
    const cloneAccount = (pkh: RawPkh) => {
      const existing = nextStates[pkh];
      if (!existing) {
        return undefined;
      }
      const copy = { ...existing };
      nextStates[pkh] = copy;
      return copy;
    };

    const signerState = cloneAccount(signerPkh);
    if (signerState && fee > 0) {
      signerState.balance = Math.max(0, signerState.balance - fee);
    }

    for (const op of estimatedOperations.operations) {
      const senderState = cloneAccount(senderPkh);
      if (!senderState) {
        continue;
      }

      switch (op.type) {
        case "tez": {
          const amount = parseMutez(op.amount);
          senderState.balance = Math.max(0, senderState.balance - amount);
          const recipientState = cloneAccount(op.recipient.pkh);
          if (recipientState) {
            recipientState.balance += amount;
          }
          break;
        }
        case "delegation": {
          const alias = findBakerAlias(op.recipient.pkh);
          senderState.delegate = {
            address: op.recipient.pkh,
            ...(alias ? { alias } : {}),
          };
          break;
        }
        case "undelegation": {
          senderState.delegate = null;
          break;
        }
        case "stake": {
          const amount = parseMutez(op.amount);
          senderState.balance = Math.max(0, senderState.balance - amount);
          senderState.stakedBalance += amount;
          break;
        }
        case "unstake": {
          const amount = parseMutez(op.amount);
          senderState.stakedBalance = Math.max(0, senderState.stakedBalance - amount);
          break;
        }
        case "contract_call": {
          const amount = parseMutez(op.amount);
          if (amount > 0) {
            senderState.balance = Math.max(0, senderState.balance - amount);
          }
          break;
        }
        case "fa1.2":
        case "fa2":
        case "contract_origination":
        case "finalize_unstake":
          break;
      }
    }

    queryClient.setQueryData<AccountStatesMap>(accountStatesKey, nextStates);
  }

  // 2. Optimistically update token balances for FA1.2 / FA2 transfers
  const tokenOps = estimatedOperations.operations.filter(
    op => op.type === "fa1.2" || op.type === "fa2"
  );
  if (prevTokenBalances && tokenOps.length > 0) {
    const nextTokenBalances: AccountTokenBalancesMap = { ...prevTokenBalances };
    for (const op of tokenOps) {
      const senderTokens = nextTokenBalances[senderPkh];
      if (senderTokens) {
        nextTokenBalances[senderPkh] = senderTokens.map(tb =>
          tb.contract === op.contract.pkh && tb.tokenId === op.tokenId
            ? { ...tb, balance: subtractBigIntClamped(tb.balance, op.amount) }
            : tb
        );
      }
      const recipientTokens = nextTokenBalances[op.recipient.pkh];
      if (recipientTokens) {
        const hasMatch = recipientTokens.some(
          tb => tb.contract === op.contract.pkh && tb.tokenId === op.tokenId
        );
        const updatedRecipient = recipientTokens.map(tb => {
          if (tb.contract === op.contract.pkh && tb.tokenId === op.tokenId) {
            return { ...tb, balance: addBigIntSafe(tb.balance, op.amount) };
          }
          return tb;
        });
        nextTokenBalances[op.recipient.pkh] = hasMatch
          ? updatedRecipient
          : [
              ...updatedRecipient,
              {
                contract: op.contract.pkh,
                tokenId: op.tokenId,
                balance: op.amount,
              },
            ];
      }
    }
    queryClient.setQueryData<AccountTokenBalancesMap>(tokenBalancesKey, nextTokenBalances);
  }

  // 3. Prepend pending optimistic operation tiles into matching cached operations queries
  const latestBlock = queryClient.getQueryData<BlockInfo>(queryKeys.latestBlock(network));
  const pendingLevel = (latestBlock?.level ?? 0) + 1;
  const timestamp = new Date().toISOString();

  const syntheticEntries: Array<{
    operation: TzktCombinedOperation;
    addresses: Set<RawPkh>;
  }> = [];

  estimatedOperations.operations.forEach((op, index) => {
    const synthetic = buildOptimisticOperation({
      op,
      senderPkh,
      opHash,
      level: pendingLevel,
      timestamp,
      fee: estimatedOperations.estimates[index]?.fee,
      currentDelegate: currentSenderDelegate,
      bakerAlias: op.type === "delegation" ? findBakerAlias(op.recipient.pkh) : undefined,
    });
    if (synthetic) {
      const opAddresses = new Set<RawPkh>([senderPkh]);
      if ("recipient" in op && op.recipient.pkh) {
        opAddresses.add(op.recipient.pkh);
      }
      syntheticEntries.push({ operation: synthetic, addresses: opAddresses });
    }
  });

  if (syntheticEntries.length > 0) {
    for (const [queryKey, data] of prevOperationsQueries) {
      if (!data) {
        continue;
      }
      const addresses = queryKey[3];
      if (!Array.isArray(addresses)) {
        continue;
      }
      const matchingOps = syntheticEntries
        .filter(entry =>
          addresses.some(addr => typeof addr === "string" && entry.addresses.has(addr))
        )
        .map(entry => entry.operation);
      if (matchingOps.length === 0) {
        continue;
      }

      const [firstPage = [], ...restPages] = data.pages;
      queryClient.setQueryData<InfiniteData<TzktCombinedOperation[]>>(queryKey, {
        ...data,
        pages: [[...matchingOps, ...firstPage], ...restPages],
      });
    }
  }

  let refetchTimer: ReturnType<typeof setTimeout> | undefined;
  if (options?.triggerRefetch !== false) {
    const delayMs = options?.refetchDelayMs ?? 5000;
    if (delayMs > 0) {
      refetchTimer = setTimeout(() => {
        refetchAllPolling(queryClient);
      }, delayMs);
    } else {
      refetchAllPolling(queryClient);
    }
  }

  return () => {
    if (refetchTimer !== undefined) {
      clearTimeout(refetchTimer);
    }
    queryClient.setQueryData<AccountStatesMap | undefined>(accountStatesKey, prevAccountStates);
    queryClient.setQueryData<AccountTokenBalancesMap | undefined>(
      tokenBalancesKey,
      prevTokenBalances
    );
    for (const [queryKey, data] of prevOperationsQueries) {
      queryClient.setQueryData<InfiniteData<TzktCombinedOperation[]> | undefined>(queryKey, data);
    }
  };
};

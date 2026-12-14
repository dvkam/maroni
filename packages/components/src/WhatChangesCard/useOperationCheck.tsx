import { type InfiniteData, type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type EstimatedAccountOperations,
  type ImplicitAccount,
  type KnownAddress,
  type MultisigAccount,
  type StoredContactInfo,
} from "@maroni/core";
import {
  type AccountTokenBalancesMap,
  type TokenTransfersMap,
  type TokensMap,
  queryKeys,
  useAllContacts,
  useAppSelector,
  useImplicitAccounts,
} from "@maroni/state";
import { type Network, isValidImplicitPkh } from "@maroni/tezos";
import { type TzktCombinedOperation } from "@maroni/tzkt";
import {
  type CSSProperties,
  type ComponentType,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  CheckFailed,
  CheckPending,
  FAILED_HEADLINE,
  HEADLINE,
  OPERATION_CHECK_HEIGHT,
  PENDING_HEADLINE,
} from "./cardParts";
import { type OperationToCheck } from "./checkOperationToSign";
import { checkOperationLocally } from "./checkOperationLocally";
import { WhatChangesCard, type WhatChangesCardProps } from "./WhatChangesCard";
import { type WhatChangesCheck, isSigningGated } from "./whatChangesCheck";
import { Box } from "../ui";

// Only the network preview is loaded later. Local findings are ready during rendering.
const loadCheck = async () => import("./checkOperationToSign");

const PENDING: WhatChangesCheck = { state: "pending" };
const FAILED: WhatChangesCheck = { state: "failed" };

type Outcome = {
  readonly check: WhatChangesCheck;
};

type Known = Omit<OperationToCheck, "operations" | "verifiedOrigin">;

/** Where a past operation of the user's sent tez or tokens, if it did. */
const recipientOf = (operation: TzktCombinedOperation, own: Set<string>): string | undefined => {
  if (operation.type === "transaction") {
    // A plain transfer the user signed, not a contract call or a contract's own operation.
    const isOwnTransfer =
      own.has(operation.sender.address) &&
      !operation.initiator &&
      operation.parameter === undefined &&
      operation.status === "applied";
    return isOwnTransfer ? operation.target?.address : undefined;
  }
  if (operation.type === "token_transfer" && operation.from && own.has(operation.from.address)) {
    return operation.to?.address;
  }
  return undefined;
};

/**
 * What the check is told about the user, read from what the app already holds: no request is
 * made for it. Recent recipients and token balances are only there if the app has loaded them.
 */
const knownTo = (
  queryClient: QueryClient,
  network: Network,
  sender: string,
  implicitAccounts: ImplicitAccount[],
  multisigLabels: Record<string, string | undefined>,
  contacts: Record<string, StoredContactInfo>
): Known => {
  // The user's multisig accounts on the network the request is for, which need not be the
  // network the app shows.
  const multisigs =
    queryClient.getQueryData<Pick<MultisigAccount, "address">[]>(queryKeys.multisigs(network)) ??
    [];
  const accounts: KnownAddress[] = [
    ...implicitAccounts.map(account => ({ pkh: account.address.pkh, label: account.label })),
    ...multisigs.map(({ address: { pkh } }) => {
      const label = multisigLabels[pkh];
      return label === undefined ? { pkh } : { pkh, label };
    }),
  ];
  const own = new Set(accounts.map(({ pkh }) => pkh));
  const savedContacts = Object.values(contacts).filter(
    contact => isValidImplicitPkh(contact.pkh) || contact.network === network.name
  );
  const trustedAddresses: KnownAddress[] = [
    ...accounts,
    ...savedContacts.map(contact => ({ pkh: contact.pkh, label: contact.name })),
  ];

  const recipients = new Set<string>();
  const activity = queryClient.getQueriesData<InfiniteData<TzktCombinedOperation[]>>({
    queryKey: ["operations", network.name],
  });
  for (const [, data] of activity) {
    for (const operation of data?.pages.flat() ?? []) {
      const recipient = recipientOf(operation, own);
      if (recipient !== undefined) {
        recipients.add(recipient);
      }
    }
  }
  const tokenTransfers = queryClient.getQueryData<TokenTransfersMap>(
    queryKeys.tokenTransfers(network)
  );
  for (const transfer of Object.values(tokenTransfers ?? {})) {
    if (transfer?.from && own.has(transfer.from.address) && transfer.to) {
      recipients.add(transfer.to.address);
    }
  }

  const balances =
    queryClient.getQueryData<AccountTokenBalancesMap>(queryKeys.tokenBalances(network))?.[sender] ??
    [];
  const tokens = queryClient.getQueryData<TokensMap>(queryKeys.tokens(network));

  return {
    trustedAddresses,
    recentOutgoingAddresses: [...recipients].filter(pkh => !own.has(pkh)).map(pkh => ({ pkh })),
    tokenBalances: new Map(
      balances.map(({ contract, tokenId, balance }) => [`${contract}:${tokenId}`, balance])
    ),
    tokenLookup: (contract, tokenId) => {
      const metadata = tokens?.[contract]?.[tokenId]?.metadata;
      if (metadata === undefined) {
        return undefined;
      }
      const decimals = metadata.decimals === undefined ? Number.NaN : Number(metadata.decimals);
      return {
        ...(metadata.symbol ? { symbol: metadata.symbol } : {}),
        ...(Number.isSafeInteger(decimals) && decimals >= 0 ? { decimals } : {}),
      };
    },
  };
};

/** A check of one request, and how many mounted pages wait for it. */
type Run = {
  readonly operations: EstimatedAccountOperations;
  readonly verifiedOrigin: string | undefined;
  outcome: Promise<Outcome>;
  watchers: number;
};

const runCheck = async (input: OperationToCheck, run: Run): Promise<Outcome> => {
  try {
    const { checkOperationToSign } = await loadCheck();
    if (run.watchers === 0) {
      // The page closed while the check was loading: the network is not asked at all.
      return { check: PENDING };
    }
    return { check: await checkOperationToSign(input) };
  } catch {
    // The check could not even be loaded.
    return { check: FAILED };
  }
};

export type OperationCheck = {
  readonly check: WhatChangesCheck;
  readonly acknowledged: boolean;
  readonly onAcknowledgedChange: (acknowledged: boolean) => void;
  /** Whether the sign button is held back now. */
  readonly isSigningGated: boolean;
  /**
   * The same, for the latest result, which can be newer than the render a click on Sign came
   * from. A page asks it right before the operation goes out.
   */
  readonly isSigningGatedNow: () => boolean;
  /** The full card, once the check has loaded. */
  readonly Card: ComponentType<WhatChangesCardProps> | undefined;
};

type State = {
  readonly operations: EstimatedAccountOperations;
  readonly verifiedOrigin: string | undefined;
  readonly outcome: Outcome;
  readonly sourceOutcome?: Outcome | undefined;
  readonly acknowledged: boolean;
};

const initialState = (
  operations: EstimatedAccountOperations,
  verifiedOrigin: string | undefined,
  check: WhatChangesCheck
): State => ({
  operations,
  verifiedOrigin,
  outcome: { check },
  acknowledged: false,
});

const riskOf = (check: WhatChangesCheck): string =>
  JSON.stringify(check.display?.notices.filter(finding => finding.severity === "critical") ?? []);

// Local findings can change when saved contacts change. The preview contributes only balances
// and its own availability notice, so an older network response cannot restore an older risk.
const withLocalFindings = (check: WhatChangesCheck, local: WhatChangesCheck): WhatChangesCheck => {
  if (check.state === "failed") {
    return { ...local, state: "failed" };
  }
  if (local.state !== "pending" || local.display === undefined || check.state !== "done") {
    return local;
  }
  const simulationNotices = check.display.notices.filter(
    finding => finding.code === "SIMULATION_UNAVAILABLE"
  );
  return {
    state: "done",
    siteNote: local.siteNote ?? "",
    display: {
      ...check.display,
      ...local.display,
      verdict:
        local.display.verdict === "clear" && simulationNotices.length > 0
          ? "warn"
          : local.display.verdict,
      rows: check.display.rows,
      simulationUnavailable: check.display.simulationUnavailable,
      notices: [...local.display.notices, ...simulationNotices],
    },
  };
};

/**
 * Checks the operations a dApp asks the user to sign, from the moment the page opens and without
 * waiting for the network. Local risks gate signing before the preview arrives.
 * Asks the network once per request, whatever the page does meanwhile. When the page closes, the
 * result is dropped, and the network is not asked at all if the check had not started yet; a
 * simulation already sent runs to its end, as the check offers no way to cancel it.
 *
 * @param verifiedOrigin - the requesting site's address, only when the protocol vouches for it.
 */
export const useOperationCheck = ({
  operations,
  verifiedOrigin,
}: {
  operations: EstimatedAccountOperations;
  verifiedOrigin?: string | undefined;
}): OperationCheck => {
  const queryClient = useQueryClient();
  const implicitAccounts = useImplicitAccounts();
  const multisigLabels = useAppSelector(s => s.multisigs.labelsMap);
  const contacts = useAllContacts();

  const input = useMemo(
    () => ({
      operations,
      verifiedOrigin,
      ...knownTo(
        queryClient,
        operations.network,
        operations.sender.address.pkh,
        implicitAccounts,
        multisigLabels,
        contacts
      ),
    }),
    [operations, verifiedOrigin, queryClient, implicitAccounts, multisigLabels, contacts]
  );
  const local = useMemo(() => checkOperationLocally(input), [input]);
  const [state, setState] = useState(() => initialState(operations, verifiedOrigin, local));
  const sameRequest = state.operations === operations && state.verifiedOrigin === verifiedOrigin;
  const check = withLocalFindings(sameRequest ? state.outcome.check : PENDING, local);
  const current: State = {
    operations,
    verifiedOrigin,
    outcome: { check },
    sourceOutcome: sameRequest ? state.sourceOutcome : undefined,
    acknowledged:
      sameRequest && riskOf(state.outcome.check) === riskOf(check) && state.acknowledged,
  };
  if (!sameRequest || riskOf(state.outcome.check) !== riskOf(check)) {
    setState(current);
  }
  // What the latest result and tick are; a click on Sign reads it after the render it came from.
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  });
  // The check of the request on the page, started once even when the effect runs again.
  const started = useRef<Run>(undefined);

  useEffect(() => {
    let run = started.current;
    if (run?.operations !== operations || run.verifiedOrigin !== verifiedOrigin) {
      const fresh: Run = {
        operations,
        verifiedOrigin,
        outcome: Promise.resolve({ check: PENDING }),
        watchers: 0,
      };
      fresh.outcome = runCheck(input, fresh);
      started.current = fresh;
      run = fresh;
    }
    const watched = run;
    watched.watchers += 1;
    let isOpen = true;
    void watched.outcome.then(outcome => {
      const previous = latest.current;
      // Dropped when the page has closed, and not set again when the effect runs again.
      if (!isOpen || (previous.operations === operations && previous.sourceOutcome === outcome)) {
        return;
      }
      const nextCheck = withLocalFindings(
        outcome.check,
        previous.outcome.check.state === "pending" ? previous.outcome.check : local
      );
      const next: State = {
        operations,
        verifiedOrigin,
        outcome: { ...outcome, check: nextCheck },
        sourceOutcome: outcome,
        acknowledged:
          previous.operations === operations &&
          previous.verifiedOrigin === verifiedOrigin &&
          riskOf(previous.outcome.check) === riskOf(nextCheck) &&
          previous.acknowledged,
      };
      latest.current = next;
      setState(next);
    });
    return () => {
      isOpen = false;
      watched.watchers -= 1;
    };
  }, [operations, verifiedOrigin, input, local]);

  const onAcknowledgedChange = (acknowledged: boolean) => {
    const previous = latest.current;
    const next: State =
      previous.operations === operations && previous.verifiedOrigin === verifiedOrigin
        ? { ...previous, acknowledged }
        : { ...initialState(operations, verifiedOrigin, local), acknowledged };
    latest.current = next;
    setState(next);
  };

  const isSigningGatedNow = () => {
    const now = latest.current;
    return (
      now.operations !== operations ||
      now.verifiedOrigin !== verifiedOrigin ||
      isSigningGated(now.outcome.check, now.acknowledged)
    );
  };

  return {
    check: current.outcome.check,
    acknowledged: current.acknowledged,
    onAcknowledgedChange,
    isSigningGated: isSigningGated(current.outcome.check, current.acknowledged),
    isSigningGatedNow,
    Card: WhatChangesCard,
  };
};

// Read by screen readers, not shown: the result can change what Sign does, so it is announced.
const VISUALLY_HIDDEN: CSSProperties = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
};

const announcementOf = (check: WhatChangesCheck): string => {
  if (check.display !== undefined && check.display.verdict !== "clear") {
    return HEADLINE[check.display.verdict];
  }
  if (check.state === "done") {
    return HEADLINE[check.display.verdict];
  }
  return check.state === "failed" ? FAILED_HEADLINE : PENDING_HEADLINE;
};

/**
 * The "What changes" card of an operation sign page. Takes the room of the result from the
 * start, so that the page does not move when it arrives.
 */
export const OperationCheckCard = ({ operationCheck }: { operationCheck: OperationCheck }) => {
  const { check, Card, acknowledged, onAcknowledgedChange } = operationCheck;
  return (
    <Box minHeight={OPERATION_CHECK_HEIGHT} position="relative" width="full">
      {Card !== undefined ? (
        <Card
          acknowledged={acknowledged}
          check={check}
          onAcknowledgedChange={onAcknowledgedChange}
        />
      ) : check.state === "failed" ? (
        <CheckFailed />
      ) : (
        <CheckPending />
      )}
      <span role="status" style={VISUALLY_HIDDEN}>
        {announcementOf(check)}
      </span>
    </Box>
  );
};

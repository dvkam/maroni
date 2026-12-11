import { useSelector } from "@tanstack/react-form";
import { networksActions, useAppDispatch } from "@maroni/state";
import { type Network, type TezosL1Network, fetchChainId } from "@maroni/tezos";
import { useRef, useState } from "react";

import { useFormContext } from "../form/contexts";
import { Alert, AlertDescription, Button, VStack } from "../ui";

export const CHAIN_CHANGED_WARNING =
  "This RPC is on a different chain than before. Operations prepared on the old one won't be sent.";

export type NetworkSaveProblem =
  | { type: "noChainId"; message: string }
  // The RPC reports another chain than the one recorded for the network.
  | { type: "chainChanged" };

/**
 * Saves a custom network from the network editor together with the chain its RPC reports, which
 * signing on the network is checked against from then on.
 *
 * It does not save a network whose RPC reports no chain. When an existing network's RPC reports
 * another chain than the recorded one, it saves only when called again with `saveAnyway` and the
 * RPC still reports the chain the user was warned about.
 */
export const useSaveNetwork = (network: Network | undefined, onSaved: () => void) => {
  const dispatch = useAppDispatch();
  const [problem, setProblem] = useState<NetworkSaveProblem | undefined>(undefined);
  // A ref, not the state above: the form may call a `saveNetwork` from an earlier render.
  const warnedChainId = useRef<string | undefined>(undefined);

  const saveNetwork = async (
    values: Omit<TezosL1Network, "chainId">,
    { saveAnyway }: { saveAnyway: boolean }
  ) => {
    let chainId: string;
    try {
      chainId = await fetchChainId(values.rpcUrl);
    } catch (error) {
      warnedChainId.current = undefined;
      setProblem({ type: "noChainId", message: error instanceof Error ? error.message : "" });
      return;
    }

    const isOtherChain = network?.chainId !== undefined && network.chainId !== chainId;
    const isConfirmed = saveAnyway && warnedChainId.current === chainId;
    if (isOtherChain && !isConfirmed) {
      warnedChainId.current = chainId;
      setProblem({ type: "chainChanged" });
      return;
    }

    warnedChainId.current = undefined;
    setProblem(undefined);
    dispatch(networksActions.upsertNetwork({ ...values, chainId }));
    onSaved();
  };

  return { saveNetwork, problem };
};

/** Why the network editor did not save, with "Save anyway" when the RPC moved to another chain. */
export const NetworkSaveNotice = ({
  problem,
  onSaveAnyway,
  marginTop,
}: {
  problem: NetworkSaveProblem | undefined;
  onSaveAnyway: () => void;
  marginTop?: string;
}) => {
  const form = useFormContext();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  if (!problem) {
    return null;
  }

  return (
    <Alert
      width="full"
      {...(marginTop === undefined ? {} : { marginTop })}
      borderRadius="8px"
      data-testid="network-save-notice"
      status={problem.type === "noChainId" ? "error" : "warning"}
    >
      <VStack alignItems="start" spacing="12px">
        <AlertDescription fontSize="sm">
          {problem.type === "noChainId" ? problem.message : CHAIN_CHANGED_WARNING}
        </AlertDescription>
        {problem.type === "chainChanged" && (
          <Button isLoading={isSubmitting} onClick={onSaveAnyway} size="sm" variant="secondary">
            Save anyway
          </Button>
        )}
      </VStack>
    </Alert>
  );
};

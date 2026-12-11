import {
  Alert,
  AlertDescription,
  AlertTitle,
  Box,
  Button,
  Flex,
  Heading,
  Icon,
  IconButton,
  Text,
} from "@maroni/components/ui";
import { useDynamicDrawerContext, useDynamicModalContext } from "@maroni/components";
import {
  type AccountOperations,
  type BatchDryRunResult,
  type Operation,
  dryRunBatchWithLocator,
  totalFee,
} from "@maroni/core";
import {
  useAsyncActionHandler,
  useBatches,
  useClearBatch,
  useDuplicateBatchItem,
  useRemoveBatchItem,
  useReorderBatchItem,
  useSelectedNetwork,
} from "@maroni/state";
import { type Network, formatPkh, networkDisplayName, prettyTezAmount } from "@maroni/tezos";
import { type ReactElement, useEffect, useId, useRef, useState } from "react";

import styles from "./BatchCart.module.css";
import { operationsText } from "./BatchCartButton";
import { useDescribeOperation } from "./describeOperation";
import { useRowKeys } from "./useRowKeys";
import { ChevronDownIcon, CopyIcon, TrashIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { ConfirmationModal } from "../ConfirmationModal";
import { EmptyMessage } from "../EmptyMessage";
import { DrawerContentWrapper } from "../Menu/DrawerContentWrapper";
import { SignPage } from "../SendFlow/Batch/SignPage";

type RowAction = "up" | "down" | "duplicate" | "remove";

// Where focus goes after a row action, which re-renders the rows: the same button of the row at
// `index`, or, if that button cannot take focus there (moving up from the top), another of the
// row's buttons.
type FocusTarget = { index: number; action: RowAction };

const FALLBACK_ACTIONS: Record<RowAction, readonly RowAction[]> = {
  up: ["up", "down", "duplicate"],
  down: ["down", "up", "duplicate"],
  duplicate: ["duplicate"],
  remove: ["remove"],
};

const focusRowButton = (list: HTMLOListElement, { index, action }: FocusTarget) => {
  const row = list.children.item(index);
  const button = FALLBACK_ACTIONS[action]
    .map(candidate => row?.querySelector<HTMLButtonElement>(`[data-row-action="${candidate}"]`))
    .find(candidate => candidate !== null && candidate !== undefined && !candidate.disabled);
  button?.focus();
};

// A check is about the operations it ran on; once the batch changes it says nothing anymore.
type Check = { operations: readonly Operation[]; result: BatchDryRunResult };

const CheckResult = ({ result, count }: { result: BatchDryRunResult; count: number }) => {
  if (result.ok) {
    return (
      <Alert borderRadius="8px" addRole={false} status="success">
        <Box>
          <AlertTitle>
            {count === 1 ? "The operation would go through" : "The batch would go through"}
          </AlertTitle>
          <AlertDescription className={styles["numbers"]}>
            Total fee: {prettyTezAmount(totalFee(result.estimated.estimates))}
          </AlertDescription>
        </Box>
      </Alert>
    );
  }
  return (
    <Alert borderRadius="8px" addRole={false} status="error">
      <Box>
        <AlertTitle>
          {result.failingIndex === null
            ? "The check failed"
            : `Operation ${result.failingIndex + 1} would fail`}
        </AlertTitle>
        <AlertDescription whiteSpace="pre-line" overflowWrap="anywhere">
          {result.errorMessage}
        </AlertDescription>
        {result.failingIndex === null && (
          <AlertDescription>This is not caused by one operation.</AlertDescription>
        )}
      </Box>
    </Alert>
  );
};

const RowButton = ({
  action,
  label,
  icon,
  isDisabled,
  onPress,
}: {
  action: RowAction;
  label: string;
  icon: ReactElement;
  isDisabled: boolean;
  onPress: () => void;
}) => (
  <IconButton
    width="44px"
    minWidth="44px"
    height="44px"
    padding="0"
    aria-label={label}
    data-row-action={action}
    icon={icon}
    isDisabled={isDisabled}
    isRound
    onClick={onPress}
    variant="ghost"
  />
);

const AccountBatch = ({ batch, network }: { batch: AccountOperations; network: Network }) => {
  const color = useColor();
  const headingId = useId();
  const describe = useDescribeOperation();
  const { openWith: openModal } = useDynamicModalContext();
  const { onClose: closeDrawer } = useDynamicDrawerContext();
  const reorder = useReorderBatchItem();
  const duplicate = useDuplicateBatchItem();
  const remove = useRemoveBatchItem();
  const clear = useClearBatch();
  const checking = useAsyncActionHandler();
  const signing = useAsyncActionHandler();

  const { sender, operations } = batch;
  const keys = useRowKeys(operations);
  const [check, setCheck] = useState<Check | null>(null);
  const result = check?.operations === operations ? check.result : null;
  const failingIndex = result?.ok === false ? result.failingIndex : null;

  const listRef = useRef<HTMLOListElement>(null);
  const focusTarget = useRef<FocusTarget | null>(null);
  // Runs after the rows have re-rendered for the action.
  useEffect(() => {
    const target = focusTarget.current;
    if (target !== null && listRef.current !== null) {
      focusTarget.current = null;
      focusRowButton(listRef.current, target);
    }
  });

  const onRowAction = (action: RowAction, index: number) => {
    switch (action) {
      case "up":
        focusTarget.current = { index: index - 1, action };
        reorder(sender, index, index - 1);
        break;
      case "down":
        focusTarget.current = { index: index + 1, action };
        reorder(sender, index, index + 1);
        break;
      case "duplicate":
        focusTarget.current = { index, action };
        duplicate(sender, index);
        break;
      case "remove":
        // The row after it takes its place; after the last row, the one before it.
        focusTarget.current = { index: Math.min(index, operations.length - 2), action };
        remove(sender, index);
        break;
    }
  };

  // The node is asked only here, and once, when a person asks for it.
  const runCheck = () =>
    checking.handleAsyncAction(async () => {
      setCheck({ operations, result: await dryRunBatchWithLocator(batch, network) });
    });

  // Signing starts with the same check; a batch that would fail stays here and says why.
  const openSignPage = () =>
    signing.handleAsyncAction(async () => {
      const outcome = await dryRunBatchWithLocator(batch, network);
      if (!outcome.ok) {
        setCheck({ operations, result: outcome });
        return;
      }
      closeDrawer();
      await openModal(<SignPage operations={outcome.estimated} />);
    });

  const confirmClear = () =>
    openModal(
      <ConfirmationModal
        buttonLabel="Clear batch"
        description={`Remove all ${operationsText(operations.length)} that ${sender.label} has queued? This cannot be undone.`}
        onSubmit={() => clear(sender)}
        title="Clear batch"
      />
    );

  const isBusy = checking.isLoading || signing.isLoading;

  return (
    <Box
      as="section"
      width="full"
      marginTop="24px"
      aria-labelledby={headingId}
      data-testid={`batch-${sender.address.pkh}`}
    >
      <Flex alignItems="center" justifyContent="space-between" gap="12px">
        <Box minWidth="0">
          <Heading
            overflow="hidden"
            color={color("900")}
            whiteSpace="nowrap"
            textOverflow="ellipsis"
            id={headingId}
            size="lg"
          >
            {sender.label}
          </Heading>
          {/* The count wraps as a whole under the address on a narrow screen. */}
          <Flex className={styles["numbers"]} flexWrap="wrap" columnGap="6px" color={color("700")}>
            <Text size="sm">{formatPkh(sender.address.pkh)}</Text>
            <Text size="sm" whiteSpace="nowrap">
              · {operationsText(operations.length)}
            </Text>
          </Flex>
        </Box>
        <Button
          height="44px"
          paddingX="12px"
          color={color("red")}
          isDisabled={isBusy}
          onClick={confirmClear}
          variant="ghost"
        >
          Clear all
        </Button>
      </Flex>
      {batch.type === "proposal" && (
        <Text marginTop="8px" color={color("700")} size="sm">
          Sent to the multisig as one proposal, signed by {batch.signer.label}.
        </Text>
      )}
      <ol ref={listRef} className={styles["list"]}>
        {operations.map((operation, index) => {
          const position = index + 1;
          const isFailing = failingIndex === index;
          return (
            <li
              key={keys[index]}
              className={styles["row"]}
              data-failing={isFailing ? "" : undefined}
              data-testid="batch-row"
            >
              <Flex alignItems="baseline" gap="12px">
                <Text className={styles["position"]} color={color("400")} aria-hidden="true">
                  {position}
                </Text>
                <Box flex="1" minWidth="0">
                  <Text
                    className={styles["description"]}
                    color={color("900")}
                    data-testid="batch-row-description"
                    size="md"
                  >
                    {describe(operation)}
                  </Text>
                  {isFailing && (
                    <Text color={color("red")} fontWeight="600" size="sm">
                      Would fail
                    </Text>
                  )}
                </Box>
              </Flex>
              <Flex justifyContent="flex-end" gap="4px" color={color("700")}>
                <RowButton
                  action="up"
                  icon=<Icon as={ChevronDownIcon} boxSize="20px" transform="rotate(180deg)" />
                  isDisabled={isBusy || index === 0}
                  label={`Move operation ${position} up`}
                  onPress={() => onRowAction("up", index)}
                />
                <RowButton
                  action="down"
                  icon=<Icon as={ChevronDownIcon} boxSize="20px" />
                  isDisabled={isBusy || index === operations.length - 1}
                  label={`Move operation ${position} down`}
                  onPress={() => onRowAction("down", index)}
                />
                <RowButton
                  action="duplicate"
                  icon=<Icon as={CopyIcon} boxSize="18px" />
                  isDisabled={isBusy}
                  label={`Duplicate operation ${position}`}
                  onPress={() => onRowAction("duplicate", index)}
                />
                <RowButton
                  action="remove"
                  icon=<Icon as={TrashIcon} boxSize="20px" />
                  isDisabled={isBusy}
                  label={`Remove operation ${position}`}
                  onPress={() => onRowAction("remove", index)}
                />
              </Flex>
            </li>
          );
        })}
      </ol>
      <Box marginTop={result === null ? "0" : "16px"} aria-live="polite" role="status">
        {result !== null && <CheckResult count={operations.length} result={result} />}
      </Box>
      <Flex gap="12px" marginTop="16px">
        <Button
          flex="1"
          isDisabled={signing.isLoading}
          isLoading={checking.isLoading}
          onClick={runCheck}
          size="lg"
          variant="tertiary"
        >
          Check
        </Button>
        <Button
          flex="1"
          isDisabled={checking.isLoading}
          isLoading={signing.isLoading}
          onClick={openSignPage}
          size="lg"
          variant="primary"
        >
          Sign
        </Button>
      </Flex>
    </Box>
  );
};

/** The operations queued on the selected network, by the account that sends them. */
export const BatchCart = () => {
  const batches = useBatches();
  const network = useSelectedNetwork();
  const color = useColor();
  const contentRef = useRef<HTMLElement>(null);

  // When the last row of an account goes, so does the button that had focus; focus then moves to
  // the drawer's first button instead of leaving the drawer.
  const batchCount = batches.length;
  useEffect(() => {
    const active = document.activeElement;
    if (active !== null && active !== document.body && active.isConnected) {
      return;
    }
    contentRef.current
      ?.closest('[role="dialog"]')
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus();
  }, [batchCount]);

  return (
    <DrawerContentWrapper
      actions={
        <Text marginTop="12px" color={color("700")} size="md">
          Queued on {networkDisplayName(network)}. Each account signs its operations together, in
          this order.
        </Text>
      }
      title="Batch"
    >
      <Box ref={contentRef} width="full">
        {batches.length === 0 ? (
          <EmptyMessage
            alignItems="flex-start"
            marginTop="40px"
            subtitle="In a send form, choose Add to batch. What you add here is signed in one go."
            title="Your batch is empty"
          />
        ) : (
          batches.map(batch => (
            <AccountBatch key={batch.sender.address.pkh} batch={batch} network={network} />
          ))
        )}
      </Box>
    </DrawerContentWrapper>
  );
};

import { Box, Button, Flex, IconButton, Text } from "@maroni/components/ui";
import { useDynamicModalContext, useRowKeys } from "@maroni/components";
import {
  type AccountOperations,
  type BatchDryRunResult,
  type Operation,
  dryRunBatchWithLocator,
  totalFee,
} from "@maroni/core";
import {
  operationsText,
  useAsyncActionHandler,
  useClearBatch,
  useDescribeOperation,
  useDuplicateBatchItem,
  useRemoveBatchItem,
  useReorderBatchItem,
  useSelectedNetwork,
} from "@maroni/state";
import { prettyTezAmount } from "@maroni/tezos";
import { type ReactElement, useEffect, useRef, useState } from "react";

import { AccountSmallTile } from "./AccountSmallTile";
import styles from "./BatchView.module.css";
import {
  CheckmarkIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  FileCopyIcon,
  TrashIcon,
  WarningIcon,
} from "../../assets/icons";
import { accountIconGradient } from "../../components/AccountTile/AccountTile";
import { ConfirmationModal } from "../../components/ConfirmationModal";
import { SignPage } from "../../components/SendFlow/Batch/SignPage";
import { headerText } from "../../components/SendFlow/SignPageHeader";
import colors from "../../style/colors";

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
      <div className={styles["result"]} data-testid="check-result">
        <CheckmarkIcon flexShrink={0} marginTop="2px" aria-hidden="true" />
        <Box>
          <Text fontWeight="600">
            {count === 1 ? "The operation would go through" : "The batch would go through"}
          </Text>
          <Text className={styles["numbers"]} marginTop="4px" color={colors.gray[400]} size="sm">
            Total fee: {prettyTezAmount(totalFee(result.estimated.estimates))}
          </Text>
        </Box>
      </div>
    );
  }
  return (
    <div className={styles["result"]} data-failed="" data-testid="check-result">
      <WarningIcon width="18px" height="18px" flexShrink={0} marginTop="2px" aria-hidden="true" />
      <Box minWidth="0">
        <Text fontWeight="600">
          {result.failingIndex === null
            ? "The check failed"
            : `Operation ${result.failingIndex + 1} would fail`}
        </Text>
        <Text className={styles["resultText"]} marginTop="4px" color={colors.gray[400]} size="sm">
          {result.errorMessage}
        </Text>
        {result.failingIndex === null && (
          <Text marginTop="4px" color={colors.gray[400]} size="sm">
            This is not caused by one operation.
          </Text>
        )}
      </Box>
    </div>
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
    className={styles["rowButton"]}
    aria-label={label}
    data-row-action={action}
    icon={icon}
    isDisabled={isDisabled}
    isRound
    onClick={onPress}
    variant="circle"
  />
);

/** One account's queued operations, in the order they are signed, with what can be done to them. */
export const BatchView = ({ operations: batch }: { operations: AccountOperations }) => {
  const describe = useDescribeOperation();
  const network = useSelectedNetwork();
  const { openWith } = useDynamicModalContext();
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
      await openWith(<SignPage initialOperations={outcome.estimated} />);
    });

  const confirmClear = () =>
    openWith(
      <ConfirmationModal
        buttonLabel="Clear batch"
        description={`Remove all ${operationsText(operations.length)} that ${sender.label} has queued? This cannot be undone.`}
        onSubmit={() => clear(sender)}
        title="Clear batch"
      />,
      { size: "sm" }
    );

  const isBusy = checking.isLoading || signing.isLoading;

  return (
    <Box
      as="section"
      width="100%"
      marginBottom="16px"
      aria-label={sender.label}
      data-testid={`batch-table-${sender.address.pkh}`}
    >
      <Flex
        alignItems="center"
        justifyContent="space-between"
        gap="16px"
        padding="20px 23px 20px 30px"
        background={accountIconGradient({
          top: "-10px",
          left: "-10px",
          account: sender,
          radius: "100px",
          opacity: "40",
          mainBackgroundColor: colors.gray[800],
        })}
        borderTopRadius="8px"
        data-testid="header"
      >
        <AccountSmallTile minWidth="0" paddingLeft={0} account={sender} />
        <Flex alignItems="center" flexShrink={0} gap="16px">
          <Text
            className={styles["numbers"]}
            color={colors.gray[400]}
            data-testid="operation-count"
            size="sm"
          >
            {operationsText(operations.length)}
          </Text>
          <IconButton
            borderRadius="4px"
            aria-label="Clear batch"
            icon=<TrashIcon stroke="currentcolor" aria-hidden="true" />
            isDisabled={isBusy}
            onClick={confirmClear}
            variant="circle"
          />
        </Flex>
      </Flex>
      <Box paddingX="30px" paddingY="20px" background={colors.gray[900]} borderBottomRadius="8px">
        {batch.type === "proposal" && (
          <Text marginBottom="8px" color={colors.gray[400]} size="sm">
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
                data-testid="operation"
              >
                <div className={styles["text"]}>
                  <Text className={styles["position"]} aria-hidden="true">
                    {position}
                  </Text>
                  <Box minWidth="0">
                    <Text className={styles["description"]} data-testid="operation-description">
                      {describe(operation)}
                    </Text>
                    {isFailing && (
                      <Text className={styles["failing"]} size="sm">
                        <WarningIcon
                          width="14px"
                          height="14px"
                          stroke="currentcolor"
                          aria-hidden="true"
                        />
                        Would fail
                      </Text>
                    )}
                  </Box>
                </div>
                <div className={styles["actions"]}>
                  <RowButton
                    action="up"
                    icon=<ChevronUpIcon stroke="currentcolor" aria-hidden="true" />
                    isDisabled={isBusy || index === 0}
                    label={`Move operation ${position} up`}
                    onPress={() => onRowAction("up", index)}
                  />
                  <RowButton
                    action="down"
                    icon=<ChevronDownIcon stroke="currentcolor" aria-hidden="true" />
                    isDisabled={isBusy || index === operations.length - 1}
                    label={`Move operation ${position} down`}
                    onPress={() => onRowAction("down", index)}
                  />
                  <RowButton
                    action="duplicate"
                    icon=<FileCopyIcon stroke="currentcolor" aria-hidden="true" />
                    isDisabled={isBusy}
                    label={`Duplicate operation ${position}`}
                    onPress={() => onRowAction("duplicate", index)}
                  />
                  <RowButton
                    action="remove"
                    icon=<TrashIcon stroke="currentcolor" aria-hidden="true" />
                    isDisabled={isBusy}
                    label={`Remove operation ${position}`}
                    onPress={() => onRowAction("remove", index)}
                  />
                </div>
              </li>
            );
          })}
        </ol>
        <Box marginTop={result === null ? "0" : "16px"} aria-live="polite" role="status">
          {result !== null && <CheckResult count={operations.length} result={result} />}
        </Box>
        <Flex justifyContent="flex-end" gap="12px" marginTop="20px">
          <Button
            isDisabled={signing.isLoading}
            isLoading={checking.isLoading}
            onClick={runCheck}
            variant="tertiary"
          >
            Check
          </Button>
          <Button
            isDisabled={checking.isLoading}
            isLoading={signing.isLoading}
            onClick={openSignPage}
            variant="primary"
          >
            {headerText(batch.type, "batch")}
          </Button>
        </Flex>
      </Box>
    </Box>
  );
};

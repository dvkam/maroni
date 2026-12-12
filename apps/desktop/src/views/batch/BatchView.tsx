import { Box, Button, Flex, IconButton, Text } from "@maroni/components/ui";
import {
  type EditableTransfer,
  batchCartTexts,
  focusAfterDialog,
  isEditableTransfer,
  useDynamicModalContext,
  useRowKeys,
} from "@maroni/components";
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
  useUpdateBatchItem,
} from "@maroni/state";
import { prettyTezAmount } from "@maroni/tezos";
import { type ReactElement, useEffect, useId, useRef, useState } from "react";

import { AccountSmallTile } from "./AccountSmallTile";
import styles from "./BatchView.module.css";
import { SaveTemplateModal } from "./SaveTemplateModal";
import { TransferEditor } from "./TransferEditor";
import {
  CheckmarkIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  FileCopyIcon,
  PenIcon,
  TrashIcon,
  WarningIcon,
} from "../../assets/icons";
import { accountIconGradient } from "../../components/AccountTile/AccountTile";
import { ConfirmationModal } from "../../components/ConfirmationModal";
import { SignPage } from "../../components/SendFlow/Batch/SignPage";
import { headerText } from "../../components/SendFlow/SignPageHeader";
import colors from "../../style/colors";

/**
 * Where focus goes once an account's batch is cleared and its section is gone: the Clear batch
 * button of the account that takes its place, or of the one before it; with no batch left, the
 * page's CSV import, the next way to add something.
 */
const focusAfterClear = (section: HTMLElement | null) => {
  const neighbour = [section?.nextElementSibling, section?.previousElementSibling].find(
    element => element?.hasAttribute("data-batch-account") === true
  );
  const next = neighbour?.querySelector<HTMLButtonElement>('[data-batch-action="clear"]');
  const page = section?.ownerDocument;
  return () =>
    next?.isConnected === true
      ? next
      : page?.querySelector<HTMLButtonElement>("[data-batch-import]");
};

type RowAction = "edit" | "up" | "down" | "duplicate" | "remove";

// Where focus goes after a row action, which re-renders the rows: the same button of the row at
// `index`, or, if that button cannot take focus there (moving up from the top), another of the
// row's buttons.
type FocusTarget = { index: number; action: RowAction };

const FALLBACK_ACTIONS: Record<RowAction, readonly RowAction[]> = {
  edit: ["edit", "up", "down", "duplicate"],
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
  // The sentence a single send's notice gives for the same failure, then the node's own words,
  // quieter and last, for whoever looks into it; they are left out when they say the same.
  const { message, detail } = result.reason;
  return (
    <div className={styles["result"]} data-failed="" data-testid="check-result">
      <WarningIcon width="18px" height="18px" flexShrink={0} marginTop="2px" aria-hidden="true" />
      <Box minWidth="0">
        <Text fontWeight="600">
          {result.failingIndex === null
            ? "The check failed"
            : `Operation ${result.failingIndex + 1} would fail`}
        </Text>
        <Text className={styles["resultText"]} marginTop="4px" size="sm">
          {message}
        </Text>
        {result.failingIndex === null && (
          <Text marginTop="4px" color={colors.gray[400]} size="sm">
            This is not caused by one operation.
          </Text>
        )}
        {detail !== undefined && detail !== message && (
          <Text
            className={styles["resultText"]}
            marginTop="4px"
            color="text.secondary"
            fontSize="13px"
            lineHeight="1.5"
            data-testid="check-detail"
          >
            {detail}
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
  describedBy,
}: {
  action: RowAction;
  label: string;
  icon: ReactElement;
  isDisabled: boolean;
  onPress: () => void;
  describedBy?: string;
}) => (
  <IconButton
    className={styles["rowButton"]}
    aria-describedby={describedBy}
    aria-label={label}
    data-row-action={action}
    icon={icon}
    isDisabled={isDisabled}
    isRound
    onClick={onPress}
    variant="circle"
  />
);

/**
 * One account's queued operations, in the order they are signed, with what can be done to them.
 * The page says which row is being edited, so that one row of the page is edited at a time; on
 * its own, the view keeps that itself.
 */
export const BatchView = ({
  operations: batch,
  editedKey: pageEditedKey,
  onEditing: onPageEditing,
}: {
  operations: AccountOperations;
  /** The key of this batch's row being edited, if one is. */
  editedKey?: string | null;
  onEditing?: (key: string | null) => void;
}) => {
  const describe = useDescribeOperation();
  const network = useSelectedNetwork();
  const { openWith } = useDynamicModalContext();
  const reorder = useReorderBatchItem();
  const update = useUpdateBatchItem();
  const duplicate = useDuplicateBatchItem();
  const remove = useRemoveBatchItem();
  const clear = useClearBatch();
  const checking = useAsyncActionHandler();
  const signing = useAsyncActionHandler();
  const rowsId = useId();

  const { sender, operations } = batch;
  const keys = useRowKeys(operations);
  const [check, setCheck] = useState<Check | null>(null);
  const result = check?.operations === operations ? check.result : null;
  const failingIndex = result?.ok === false ? result.failingIndex : null;

  const [ownEditedKey, setOwnEditedKey] = useState<string | null>(null);
  const editedKey = pageEditedKey === undefined ? ownEditedKey : pageEditedKey;
  const onEditing = onPageEditing ?? setOwnEditedKey;
  // An open row form has not changed the batch yet, so checking, signing or saving a template
  // would not include what is being typed. They wait for Save or Cancel.
  const isEditing = editedKey !== null && keys.includes(editedKey);

  const sectionRef = useRef<HTMLElement>(null);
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
      case "edit":
        // The form takes focus itself.
        onEditing(keys[index] ?? null);
        break;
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

  // Saving replaces the row's operation, so the row is drawn anew; focus finds its Edit button
  // by its place in the list.
  const closeEditor = (index: number, edited?: EditableTransfer) => {
    focusTarget.current = { index, action: "edit" };
    if (edited !== undefined) {
      update(sender, index, edited);
    }
    onEditing(null);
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
        onSubmit={() => {
          const target = focusAfterClear(sectionRef.current);
          clear(sender);
          focusAfterDialog(target);
        }}
        title="Clear batch"
      />,
      { size: "sm" }
    );

  const isBusy = checking.isLoading || signing.isLoading;

  return (
    // A card with a quiet edge, so its list stands apart from the page of the same colour. The
    // account's glow fades out inside the header, short of the list below it.
    <Box
      ref={sectionRef}
      as="section"
      width="100%"
      marginBottom="16px"
      border="1px solid"
      borderColor={colors.gray[700]}
      borderRadius="8px"
      aria-label={sender.label}
      data-batch-account=""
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
          radius: "80px",
          opacity: "40",
          mainBackgroundColor: colors.gray[800],
        })}
        borderTopRadius="7px"
        data-testid="header"
      >
        <AccountSmallTile flex="1" minWidth="0" paddingLeft={0} account={sender} />
        <Flex alignItems="center" flexShrink={0} gap="16px">
          <Text
            className={styles["numbers"]}
            color={colors.gray[400]}
            data-testid="operation-count"
            size="sm"
          >
            {operationsText(operations.length)}
          </Text>
          {/* Clearing the account's batch is a removal, as on each row: it looks as the rows'
              Remove does. */}
          <IconButton
            className={styles["rowButton"]}
            aria-label="Clear batch"
            data-batch-action="clear"
            icon=<TrashIcon stroke="currentcolor" aria-hidden="true" />
            isDisabled={isBusy}
            isRound
            onClick={confirmClear}
            variant="circle"
          />
        </Flex>
      </Flex>
      <Box paddingX="30px" paddingY="20px" background={colors.gray[900]} borderBottomRadius="7px">
        {batch.type === "proposal" && (
          <Text marginBottom="8px" color={colors.gray[400]} size="sm">
            Sent to the multisig as one proposal, signed by {batch.signer.label}.
          </Text>
        )}
        <ol ref={listRef} className={styles["list"]}>
          {operations.map((operation, index) => {
            const position = index + 1;
            const isFailing = failingIndex === index;
            const descriptionId = `${rowsId}-${keys[index]}`;
            const editable = isEditableTransfer(operation) ? operation : undefined;
            const isEdited = editable !== undefined && keys[index] === editedKey;
            return (
              <li
                key={keys[index]}
                className={styles["row"]}
                data-editing={isEdited ? "" : undefined}
                data-failing={isFailing ? "" : undefined}
                data-testid="operation"
              >
                <div className={styles["text"]}>
                  <Text className={styles["position"]} aria-hidden="true">
                    {position}
                  </Text>
                  <Box minWidth="0">
                    <Text
                      id={descriptionId}
                      className={styles["description"]}
                      data-testid="operation-description"
                    >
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
                {isEdited ? (
                  <TransferEditor
                    onCancel={() => closeEditor(index)}
                    onSave={edited => closeEditor(index, edited)}
                    position={position}
                    transfer={editable}
                  />
                ) : (
                  <div className={styles["actions"]}>
                    {editable !== undefined && (
                      <RowButton
                        action="edit"
                        describedBy={descriptionId}
                        icon=<PenIcon stroke="currentcolor" aria-hidden="true" />
                        isDisabled={isBusy}
                        label={batchCartTexts.editOperationLabel(position)}
                        onPress={() => onRowAction("edit", index)}
                      />
                    )}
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
                )}
              </li>
            );
          })}
        </ol>
        <Box marginTop={result === null ? "0" : "16px"} aria-live="polite" role="status">
          {result !== null && <CheckResult count={operations.length} result={result} />}
        </Box>
        <Flex alignItems="center" gap="12px" marginTop="20px">
          <Button
            marginRight="auto"
            isDisabled={isBusy || isEditing}
            onClick={() => openWith(<SaveTemplateModal operations={operations} />, { size: "md" })}
            variant="tertiary"
          >
            {batchCartTexts.SAVE_AS_TEMPLATE}
          </Button>
          <Button
            isDisabled={signing.isLoading || isEditing}
            isLoading={checking.isLoading}
            onClick={runCheck}
            variant="tertiary"
          >
            Check
          </Button>
          <Button
            isDisabled={checking.isLoading || isEditing}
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

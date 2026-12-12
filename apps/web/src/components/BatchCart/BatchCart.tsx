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
import {
  type EditableTransfer,
  batchCartTexts,
  focusAfterDialog,
  isEditableTransfer,
  useDynamicDrawerContext,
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
  useBatches,
  useClearBatch,
  useCurrentAccount,
  useDescribeOperation,
  useDuplicateBatchItem,
  useRemoveBatchItem,
  useReorderBatchItem,
  useSelectedNetwork,
  useUpdateBatchItem,
} from "@maroni/state";
import {
  type Network,
  type RawPkh,
  formatPkh,
  networkDisplayName,
  prettyTezAmount,
} from "@maroni/tezos";
import { type ReactElement, useEffect, useId, useRef, useState } from "react";

import styles from "./BatchCart.module.css";
import { BatchTemplates } from "./BatchTemplates";
import { CsvImport } from "./CsvImport";
import { SaveTemplateModal } from "./SaveTemplateModal";
import { TransferEditor } from "./TransferEditor";
import { ChevronDownIcon, CopyIcon, EditIcon, TrashIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { ConfirmationModal } from "../ConfirmationModal";
import { EmptyMessage } from "../EmptyMessage";
import { DrawerContentWrapper } from "../Menu/DrawerContentWrapper";
import { SignPage } from "../SendFlow/Batch/SignPage";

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

/**
 * Where focus goes once an account's batch is cleared and its section is gone: the Clear all
 * button of the account that takes its place, or of the one before it; with no batch left, the
 * file import, the next way to add something.
 */
const focusAfterClear = (section: HTMLElement | null) => {
  const neighbour = [section?.nextElementSibling, section?.previousElementSibling].find(
    element => element?.hasAttribute("data-batch-account") === true
  );
  const next = neighbour?.querySelector<HTMLButtonElement>('[data-batch-action="clear"]');
  const cart = section?.closest('[role="dialog"]');
  return () =>
    next?.isConnected === true ? next : cart?.querySelector<HTMLInputElement>('input[type="file"]');
};

/** The row being edited: one in the whole cart, named by its account and its row key. */
type EditedRow = { pkh: RawPkh; key: string };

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
  // The sentence a single send's notice gives for the same failure, then the node's own words,
  // quieter and last, for whoever looks into it; they are left out when they say the same.
  const { message, detail } = result.reason;
  return (
    <Alert borderRadius="8px" addRole={false} status="error">
      <Box>
        <AlertTitle>
          {result.failingIndex === null
            ? "The check failed"
            : `Operation ${result.failingIndex + 1} would fail`}
        </AlertTitle>
        <AlertDescription overflowWrap="anywhere">{message}</AlertDescription>
        {result.failingIndex === null && (
          <AlertDescription>This is not caused by one operation.</AlertDescription>
        )}
        {detail !== undefined && detail !== message && (
          <Text
            marginTop="4px"
            color="text.secondary"
            fontSize="13px"
            lineHeight="1.5"
            whiteSpace="pre-line"
            overflowWrap="anywhere"
            data-testid="check-detail"
          >
            {detail}
          </Text>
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
    width="44px"
    minWidth="44px"
    height="44px"
    padding="0"
    aria-describedby={describedBy}
    aria-label={label}
    data-row-action={action}
    icon={icon}
    isDisabled={isDisabled}
    isRound
    onClick={onPress}
    variant="ghost"
  />
);

const AccountBatch = ({
  batch,
  network,
  editedKey,
  onEditing,
}: {
  batch: AccountOperations;
  network: Network;
  /** The key of this batch's row being edited, if one is. */
  editedKey: string | null;
  onEditing: (key: string | null) => void;
}) => {
  const color = useColor();
  const headingId = useId();
  const describe = useDescribeOperation();
  const { openWith: openModal } = useDynamicModalContext();
  const { onClose: closeDrawer } = useDynamicDrawerContext();
  const reorder = useReorderBatchItem();
  const update = useUpdateBatchItem();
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
      closeDrawer();
      await openModal(<SignPage operations={outcome.estimated} />);
    });

  const confirmClear = () =>
    openModal(
      <ConfirmationModal
        buttonLabel="Clear batch"
        description={`Remove all ${operationsText(operations.length)} that ${sender.label} has queued? This cannot be undone.`}
        onSubmit={() => {
          const target = focusAfterClear(sectionRef.current);
          clear(sender);
          focusAfterDialog(target);
        }}
        title="Clear batch"
      />
    );

  const isBusy = checking.isLoading || signing.isLoading;

  return (
    <Box
      ref={sectionRef}
      as="section"
      width="full"
      marginTop="24px"
      aria-labelledby={headingId}
      data-batch-account=""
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
          {...(isBusy ? {} : { color: color("red") })}
          data-batch-action="clear"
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
          const descriptionId = `${headingId}-${keys[index]}`;
          const editable = isEditableTransfer(operation) ? operation : undefined;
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
                    id={descriptionId}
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
              {editable !== undefined && keys[index] === editedKey ? (
                <TransferEditor
                  onCancel={() => closeEditor(index)}
                  onSave={edited => closeEditor(index, edited)}
                  position={position}
                  transfer={editable}
                />
              ) : (
                <Flex justifyContent="flex-end" gap="4px" color={color("700")}>
                  {editable !== undefined && (
                    <RowButton
                      action="edit"
                      describedBy={descriptionId}
                      icon=<Icon as={EditIcon} boxSize="18px" />
                      isDisabled={isBusy}
                      label={batchCartTexts.editOperationLabel(position)}
                      onPress={() => onRowAction("edit", index)}
                    />
                  )}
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
              )}
            </li>
          );
        })}
      </ol>
      <Button
        height="44px"
        marginTop="8px"
        paddingX="12px"
        // A colour of its own would hide the theme's disabled look.
        {...(isBusy || isEditing ? {} : { color: color("700") })}
        isDisabled={isBusy || isEditing}
        onClick={() => openModal(<SaveTemplateModal operations={operations} />)}
        size="md"
        variant="ghost"
      >
        {batchCartTexts.SAVE_AS_TEMPLATE}
      </Button>
      <Box marginTop={result === null ? "0" : "16px"} aria-live="polite" role="status">
        {result !== null && <CheckResult count={operations.length} result={result} />}
      </Box>
      <Flex gap="12px" marginTop="16px">
        <Button
          flex="1"
          isDisabled={signing.isLoading || isEditing}
          isLoading={checking.isLoading}
          onClick={runCheck}
          size="lg"
          variant="tertiary"
        >
          Check
        </Button>
        <Button
          flex="1"
          isDisabled={checking.isLoading || isEditing}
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
  const account = useCurrentAccount();
  const color = useColor();
  const contentRef = useRef<HTMLElement>(null);
  const [edited, setEdited] = useState<EditedRow | null>(null);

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
            subtitle={`In a send form, choose ${batchCartTexts.ADD_TO_BATCH}, or import a file or a template below. What you add here is signed in one go.`}
            title="Your batch is empty"
          />
        ) : (
          batches.map(batch => {
            const pkh = batch.sender.address.pkh;
            return (
              <AccountBatch
                key={pkh}
                batch={batch}
                editedKey={edited?.pkh === pkh ? edited.key : null}
                network={network}
                onEditing={key => setEdited(key === null ? null : { pkh, key })}
              />
            );
          })
        )}
        {account !== undefined && (
          <>
            <CsvImport account={account} />
            <BatchTemplates account={account} />
          </>
        )}
      </Box>
    </DrawerContentWrapper>
  );
};

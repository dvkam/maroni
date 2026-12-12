import {
  type AnyFieldApi,
  type EditableTransfer,
  type KnownAddress,
  amountProblem,
  amountRule,
  batchCartTexts,
  editedTransfer,
  recipientProblem,
  recipientText,
  resolveRecipient,
  useAppForm,
  useFormSelector,
  writtenAmount,
} from "@maroni/components";
import {
  Button,
  FormControl,
  FormLabel,
  Input,
  InputGroup,
  InputRightElement,
} from "@maroni/components/ui";
import { useContactsForSelectedNetwork, useGetToken, useImplicitAccounts } from "@maroni/state";
import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from "react";

import styles from "./BatchView.module.css";
import { FormErrorMessage } from "../../components/FormErrorMessage";

/** Accounts and contacts the recipient field suggests, as the send form's address field does. */
const useKnownAddresses = (): KnownAddress[] => {
  const contacts = useContactsForSelectedNetwork();
  const accounts = useImplicitAccounts();
  return [
    ...contacts.map(({ name, pkh }) => ({ name, pkh })),
    ...accounts.map(account => ({ name: account.label, pkh: account.address.pkh })),
  ];
};

// A field left for Save or Cancel does not show its error yet: the message would push the button
// down between the press and the release, and the click would be lost. Save shows it anyway.
const isLeftForOwnButton = ({ currentTarget, relatedTarget }: FocusEvent<HTMLInputElement>) =>
  relatedTarget instanceof HTMLButtonElement &&
  currentTarget.form !== null &&
  currentTarget.form.contains(relatedTarget);

// An error shows once the field is left or the form is submitted, and from then on follows
// every change, so it goes away as soon as the value is fixed.
const useShownProblem = (field: AnyFieldApi): string | undefined => {
  const problem = useFormSelector(field.store, state =>
    state.meta.errors.find((error): error is string => typeof error === "string")
  );
  const isLeft = useFormSelector(field.store, state => state.meta.isBlurred);
  const isSubmitted = useFormSelector(field.form.store, state => state.submissionAttempts > 0);
  return isLeft || isSubmitted ? problem : undefined;
};

const EditField = ({
  field,
  label,
  inputRef,
  unit,
  className,
  children,
  ...inputProps
}: {
  field: AnyFieldApi;
  label: string;
  inputRef: RefObject<HTMLInputElement | null>;
  unit?: string;
  className?: string | undefined;
  children?: ReactNode;
  inputMode?: "decimal" | "numeric" | "text";
  list?: string;
  placeholder?: string;
}) => {
  const problemId = useId();
  const raw = useFormSelector(field.store, state => state.value);
  const problem = useShownProblem(field);
  const input = (
    <Input
      ref={inputRef}
      paddingRight={unit ? "72px" : "16px"}
      aria-describedby={problem === undefined ? undefined : problemId}
      autoComplete="off"
      data-1p-ignore
      name={field.name}
      onBlur={event => {
        if (!isLeftForOwnButton(event)) {
          field.handleBlur();
        }
      }}
      onChange={event => field.handleChange(event.target.value)}
      spellCheck={false}
      value={typeof raw === "string" ? raw : ""}
      {...inputProps}
    />
  );
  return (
    <FormControl className={className} isInvalid={problem !== undefined}>
      <FormLabel>{label}</FormLabel>
      {unit ? (
        <InputGroup>
          {input}
          <InputRightElement
            className={styles["numbers"]}
            marginRight="16px"
            color="text.secondary"
          >
            {unit}
          </InputRightElement>
        </InputGroup>
      ) : (
        input
      )}
      {children}
      {problem !== undefined && <FormErrorMessage id={problemId}>{problem}</FormErrorMessage>}
    </FormControl>
  );
};

/**
 * A queued transfer's recipient and amount, edited where the row is. Enter saves and Escape
 * cancels; both hand the row back to the page, which puts focus on its Edit button again.
 */
export const TransferEditor = ({
  transfer,
  position,
  onSave,
  onCancel,
}: {
  transfer: EditableTransfer;
  position: number;
  onSave: (transfer: EditableTransfer) => void;
  onCancel: () => void;
}) => {
  const getToken = useGetToken();
  const known = useKnownAddresses();
  const listId = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const recipientRef = useRef<HTMLInputElement>(null);
  const token =
    transfer.type === "tez" ? undefined : getToken(transfer.contract.pkh, transfer.tokenId);
  const rule = amountRule(transfer, token);

  const form = useAppForm({
    defaultValues: {
      amount: writtenAmount(transfer, rule),
      recipient: recipientText(transfer.recipient.pkh, known),
    },
    onSubmit: ({ value }) => {
      const recipient = resolveRecipient(value.recipient, known);
      if (recipient !== undefined) {
        onSave(editedTransfer(transfer, { recipient, amount: value.amount }, rule));
      }
    },
    // Focus goes to the first field that needs fixing, so its message is read out.
    onSubmitInvalid: ({ formApi }) => {
      const firstProblem = (["amount", "recipient"] as const).find(
        name => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0
      );
      (firstProblem === "recipient" ? recipientRef : amountRef).current?.focus();
    },
  });

  useEffect(() => {
    amountRef.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  return (
    <form.AppForm>
      <form
        className={styles["editor"]}
        aria-label={batchCartTexts.editOperationLabel(position)}
        noValidate
        onKeyDown={onKeyDown}
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div className={styles["editorFields"]}>
          <form.Field
            name="amount"
            validators={{ onChange: ({ value }) => amountProblem(value, rule) }}
          >
            {field => (
              <EditField
                className={styles["amountField"]}
                field={field}
                inputMode={rule.decimals === 0 ? "numeric" : "decimal"}
                inputRef={amountRef}
                label={rule.label}
                unit={rule.unit}
              />
            )}
          </form.Field>
          <form.Field
            name="recipient"
            validators={{ onChange: ({ value }) => recipientProblem(value, known) }}
          >
            {field => (
              <EditField
                className={styles["recipientField"]}
                field={field}
                inputRef={recipientRef}
                label={batchCartTexts.EDIT_TO_LABEL}
                list={listId}
                placeholder="Enter address or contact name"
              >
                <datalist id={listId}>
                  {known.map(({ name, pkh }) => (
                    <option key={pkh} value={name}>
                      {pkh}
                    </option>
                  ))}
                </datalist>
              </EditField>
            )}
          </form.Field>
        </div>
        <div className={styles["editorActions"]}>
          <Button onClick={onCancel} size="md" variant="tertiary">
            {batchCartTexts.EDIT_CANCEL}
          </Button>
          <Button size="md" type="submit" variant="primary">
            {batchCartTexts.EDIT_SAVE}
          </Button>
        </div>
      </form>
    </form.AppForm>
  );
};

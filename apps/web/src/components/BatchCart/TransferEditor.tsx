import {
  Button,
  Flex,
  FormControl,
  FormLabel,
  Icon,
  Input,
  InputGroup,
  InputRightElement,
  Text,
} from "@maroni/components/ui";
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

import styles from "./BatchCart.module.css";
import { AlertCircleIcon } from "../../assets/icons";

// On a phone, focusing a field opens the keyboard over the row being edited before it has been
// read; the form itself takes focus there, and a tap picks the field.
const prefersFormFocus = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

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
  children,
  ...inputProps
}: {
  field: AnyFieldApi;
  label: string;
  inputRef: RefObject<HTMLInputElement | null>;
  unit?: string;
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
    <FormControl isInvalid={problem !== undefined}>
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
      {problem !== undefined && (
        <Text id={problemId} className={styles["problem"]} size="sm">
          <Icon as={AlertCircleIcon} boxSize="16px" flexShrink={0} aria-hidden="true" />
          {problem}
        </Text>
      )}
    </FormControl>
  );
};

/**
 * A queued transfer's recipient and amount, edited where the row is. Enter saves and Escape
 * cancels; both hand the row back to the cart, which puts focus on its Edit button again.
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
  const formRef = useRef<HTMLFormElement>(null);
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
    (prefersFormFocus() ? formRef : amountRef).current?.focus();
  }, []);

  // Escape belongs to the row while it is edited: it must not also close the drawer.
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
        ref={formRef}
        className={styles["editor"]}
        aria-label={batchCartTexts.editOperationLabel(position)}
        noValidate
        onKeyDown={onKeyDown}
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        tabIndex={-1}
      >
        <form.Field
          name="amount"
          validators={{ onChange: ({ value }) => amountProblem(value, rule) }}
        >
          {field => (
            <EditField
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
        <Flex justifyContent="flex-end" gap="8px">
          <Button height="44px" paddingX="16px" onClick={onCancel} size="md" variant="ghost">
            {batchCartTexts.EDIT_CANCEL}
          </Button>
          <Button height="44px" paddingX="20px" size="md" type="submit" variant="primary">
            {batchCartTexts.EDIT_SAVE}
          </Button>
        </Flex>
      </form>
    </form.AppForm>
  );
};

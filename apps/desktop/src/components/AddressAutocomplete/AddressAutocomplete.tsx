import { useFieldContext, useFormSelector } from "@maroni/components";
import {
  Box,
  Center,
  FormLabel,
  IconButton,
  Input,
  InputGroup,
  InputRightElement,
} from "@maroni/components/ui";
import { type Account, type Contact } from "@maroni/core";
import {
  useAllAccounts,
  useBakerList,
  useGetOwnedSignersForAccount,
  useImplicitAccounts,
} from "@maroni/state";
import { isAddressValid, parsePkh } from "@maroni/tezos";
import { useId, useRef, useState } from "react";

import styles from "./AddressAutocomplete.module.css";
import { type BaseProps } from "./BaseProps";
import { getSuggestions } from "./getSuggestions";
import { Suggestions } from "./Suggestions";
import { ChevronDownIcon, XMarkIcon } from "../../assets/icons";
import colors from "../../style/colors";
import { AddressTile } from "../AddressTile/AddressTile";

export const AddressAutocomplete = ({
  contacts,
  isDisabled,
  isLoading = false,
  allowUnknown,
  inputName,
  onUpdate,
  label,
  keepValid,
  style,
  size,
  hideBalance = false,
}: BaseProps & { contacts: Contact[] }) => {
  const field = useFieldContext<string>();
  const currentRealValue = useFormSelector(field.store, state => state.value);
  const fieldIdName = inputName ?? String(field.name);
  const inputId = useId();
  const labelId = useId();

  const [rawValue, setRawValue] = useState(() => {
    if (keepValid || !currentRealValue) {
      return "";
    }
    return contacts.find(c => c.pkh === currentRealValue)?.name || currentRealValue;
  });
  const [hideSuggestions, setHideSuggestions] = useState(true);
  const suggestions = getSuggestions(rawValue, contacts);

  const handleChange = (newValue: string) => {
    setRawValue(newValue);

    const contact = contacts.find(contact => contact.name === newValue || contact.pkh === newValue);
    let newRealValue: string;
    if (contact !== undefined) {
      newRealValue = contact.pkh;
      setHideSuggestions(true);
    } else if (allowUnknown && isAddressValid(newValue)) {
      newRealValue = newValue;
    } else if (keepValid) {
      return;
    } else {
      newRealValue = "";
    }

    field.handleChange(newRealValue);
    if (onUpdate) {
      onUpdate(newRealValue);
    }
  };

  let state = "raw_input";

  if (isLoading) {
    state = "selected_tile";
  } else if (isDisabled) {
    state = "disabled_tile";
  } else if (currentRealValue) {
    state = "selected_tile";
  }

  const clearInput = () => {
    handleChange("");
    setHideSuggestions(false);
  };

  // Cleared from its button, the selected address gives way to the input, which takes the focus
  // the button had, so the keyboard stays in the field.
  const focusInputOnMount = useRef(false);
  const clearFromButton = () => {
    focusInputOnMount.current = !keepValid;
    clearInput();
  };

  return (
    <Box data-testid={`address-autocomplete-${fieldIdName}`}>
      <FormLabel id={labelId} htmlFor={inputId}>
        {label}
      </FormLabel>
      {state === "disabled_tile" && <AddressTile address={parsePkh(currentRealValue)} />}
      {/* The selected address is a group named by the field's label. Its button, the icon at
          the end, stretches over the whole tile, so a press anywhere on it clears the address
          (or, for a field that keeps its value, opens the list), and the keyboard reaches it. */}
      {state === "selected_tile" && (
        <Box
          className={styles["tile"]}
          height="48px"
          background={colors.gray[800]}
          border="1px solid"
          borderColor={colors.gray[500]}
          borderRadius="4px"
          aria-labelledby={labelId}
          data-testid={`selected-address-tile-${currentRealValue}`}
          paddingY={0}
          role="group"
        >
          <Center justifyContent="space-between">
            <AddressTile
              width={size === "short" ? "338px" : "365px"}
              paddingTop="8px"
              background="transparent"
              address={parsePkh(currentRealValue)}
            />
            <IconButton
              className={styles["clear"]}
              marginRight={keepValid ? "12px" : "14px"}
              aria-label={keepValid ? "Show address suggestions" : "Clear address"}
              data-testid="clear-selected-button"
              icon={keepValid ? <ChevronDownIcon data-testid="chevron-icon" /> : <XMarkIcon />}
              onClick={clearFromButton}
              variant="unstyled"
            />
          </Center>
        </Box>
      )}
      {state === "raw_input" && (
        <InputGroup>
          <Input
            {...style}
            ref={element => {
              if (element !== null && focusInputOnMount.current) {
                focusInputOnMount.current = false;
                element.focus();
              }
            }}
            // Named by the field's label; a field shown without one keeps its name in the form.
            {...(label === "" ? { "aria-label": fieldIdName } : {})}
            autoComplete="off"
            id={inputId}
            onBlur={e => {
              e.preventDefault();
              setHideSuggestions(true);
              if (keepValid && currentRealValue !== e.target.value) {
                // if the user types something invalid and then blurs, we want to keep the last valid value
                handleChange(currentRealValue);
                field.handleBlur();
                return;
              }
              handleChange(e.target.value);
              field.handleBlur();
            }}
            onChange={e => handleChange(e.target.value)}
            onFocus={() => setHideSuggestions(false)}
            placeholder="Enter address or contact name"
            value={rawValue}
          />
          <InputRightElement>
            {rawValue ? (
              <CrossButton onClick={clearInput} />
            ) : (
              <ChevronDownIcon data-testid="chevron-icon" />
            )}
          </InputRightElement>
        </InputGroup>
      )}
      <Input
        marginBottom={0}
        data-testid={`real-address-input-${fieldIdName}`}
        name={fieldIdName}
        readOnly
        type="hidden"
        value={currentRealValue}
      />

      {!hideSuggestions && (
        <Suggestions contacts={suggestions} hideBalance={hideBalance} onChange={handleChange} />
      )}
    </Box>
  );
};

// Clears what is typed: a button that looks as its icon alone does.
const CrossButton = ({ onClick }: { onClick: () => void }) => (
  <IconButton
    aria-label="Clear address input"
    data-testid="clear-input-button"
    icon=<XMarkIcon />
    onClick={onClick}
    variant="unstyled"
  />
);

export const OwnedImplicitAccountsAutocomplete = (props: BaseProps) => {
  const accounts = useImplicitAccounts().map(account => ({
    name: account.label,
    pkh: account.address.pkh,
  }));

  return <AddressAutocomplete {...props} contacts={accounts} />;
};

export const OwnedAccountsAutocomplete = (props: BaseProps) => {
  const accounts = useAllAccounts().map(account => ({
    name: account.label,
    pkh: account.address.pkh,
  }));

  return <AddressAutocomplete {...props} contacts={accounts} />;
};

export const BakersAutocomplete = (props: BaseProps) => {
  const bakers = useBakerList().map(baker => ({
    name: baker.name,
    pkh: baker.address,
  }));

  return <AddressAutocomplete {...props} contacts={bakers} hideBalance />;
};

export const AvailableSignersAutocomplete = (
  props: Omit<BaseProps, "allowUnknown"> & { account: Account }
) => {
  const getSigners = useGetOwnedSignersForAccount();
  const signers = getSigners(props.account).map(signer => ({
    name: signer.label,
    pkh: signer.address.pkh,
  }));

  return (
    <AddressAutocomplete
      allowUnknown={false}
      contacts={signers}
      isDisabled={signers.length === 1}
      {...props}
    />
  );
};

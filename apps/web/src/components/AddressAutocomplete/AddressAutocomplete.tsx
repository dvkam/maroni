import {
  Box,
  Center,
  FormLabel,
  Icon,
  type IconProps,
  Input,
  InputGroup,
  InputRightElement,
} from "@maroni/components/ui";
import { type AnyFieldApi, useFormSelector } from "@maroni/components";
import { type Account, type Contact } from "@maroni/core";
import {
  useAllAccounts,
  useBakerList,
  useGetOwnedSignersForAccount,
  useImplicitAccounts,
} from "@maroni/state";
import { isAddressValid, parsePkh } from "@maroni/tezos";
import { useId, useState } from "react";

import { type BaseProps } from "./BaseProps";
import { getSuggestions } from "./getSuggestions";
import { Suggestions } from "./Suggestions";
import { ChevronDownIcon, StubIcon as XMarkIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { useDynamicFormContext } from "../form/useDynamicFormContext";
import { AddressTile } from "../AddressTile/AddressTile";

type AddressAutocompleteFieldProps = {
  field: AnyFieldApi;
  contacts: Contact[];
  isDisabled?: boolean | undefined;
  isLoading: boolean;
  allowUnknown: boolean;
  inputName: string;
  onUpdate?: ((value: string) => void) | undefined;
  label: string;
  keepValid?: boolean | undefined;
  style?: BaseProps["style"] | undefined;
  size?: BaseProps["size"] | undefined;
};

const AddressAutocompleteField = ({
  field,
  contacts,
  isDisabled,
  isLoading,
  allowUnknown,
  inputName,
  onUpdate,
  label,
  keepValid,
  style,
  size,
}: AddressAutocompleteFieldProps) => {
  const inputId = useId();
  const color = useColor();

  const rawFieldValue = useFormSelector(field.store, state => state.value);
  const currentRealValue = typeof rawFieldValue === "string" ? rawFieldValue : "";

  const [rawValue, setRawValue] = useState(() => {
    if (keepValid || !currentRealValue) {
      return "";
    }
    return contacts.find(c => c.pkh === currentRealValue)?.name || currentRealValue;
  });
  const [hideSuggestions, setHideSuggestions] = useState(true);
  const [suggestions, setSuggestions] = useState(getSuggestions("", contacts));

  const handleChange = (newValue: string) => {
    setRawValue(newValue);
    setSuggestions(getSuggestions(newValue, contacts));

    const contact = contacts.find(item => item.name === newValue || item.pkh === newValue);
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
    onUpdate?.(newRealValue);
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

  return (
    <Box data-testid={`address-autocomplete-${inputName}`}>
      <FormLabel htmlFor={inputId}>{label}</FormLabel>
      {state === "disabled_tile" && <AddressTile address={parsePkh(currentRealValue)} />}
      {state === "selected_tile" && (
        <Box
          height="48px"
          background={color("100")}
          border="1px solid"
          borderColor={color("300")}
          borderRadius="4px"
          data-testid={`selected-address-tile-${currentRealValue}`}
          data-maroni-control="Clear address"
          onClick={clearInput}
          paddingY={0}
        >
          <Center
            justifyContent="space-between"
            height="100%"
            cursor="pointer"
            data-testid="clear-selected-button"
          >
            <AddressTile
              width={size === "short" ? "338px" : "full"}
              background="transparent"
              address={parsePkh(currentRealValue)}
              paddingY={{ base: "3px", md: "8px" }}
              size="xs"
            />
            {keepValid ? (
              <Icon as={ChevronDownIcon} marginRight="12px" data-testid="chevron-icon" />
            ) : (
              <CrossButton marginRight="12px" onClick={clearInput} />
            )}
          </Center>
        </Box>
      )}
      {state === "raw_input" && (
        <InputGroup>
          <Input
            {...style}
            paddingRight="40px"
            aria-label={inputName}
            autoComplete="off"
            id={inputId}
            onBlur={e => {
              e.preventDefault();
              setHideSuggestions(true);
              field.handleBlur();
              if (keepValid && currentRealValue !== e.target.value) {
                // if the user types something invalid and then blurs, we want to keep the last valid value
                return handleChange(currentRealValue);
              }
              handleChange(e.target.value);
            }}
            onChange={e => handleChange(e.target.value)}
            onFocus={() => setHideSuggestions(false)}
            placeholder="Enter address or contact name"
            value={rawValue}
          />
          <InputRightElement marginRight="12px">
            {rawValue ? (
              <CrossButton onClick={clearInput} />
            ) : (
              <ChevronDownIcon
                data-testid="chevron-icon"
                data-maroni-control="Show address suggestions"
                onClick={() => setHideSuggestions(false)}
              />
            )}
          </InputRightElement>
        </InputGroup>
      )}
      <Input
        marginBottom={0}
        data-testid={`real-address-input-${inputName}`}
        name={inputName}
        readOnly
        type="hidden"
        value={currentRealValue}
      />

      {!hideSuggestions && <Suggestions contacts={suggestions} onChange={handleChange} />}
    </Box>
  );
};

export const AddressAutocomplete = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>({
  contacts,
  isDisabled,
  isLoading = false,
  allowUnknown,
  inputName,
  onUpdate,
  validate,
  label,
  keepValid,
  style,
  size,
}: BaseProps<T, U> & { contacts: Contact[] }) => {
  const form = useDynamicFormContext();

  const validateValue = ({ value: raw }: { value: unknown }) => {
    const val = typeof raw === "string" ? raw : "";
    if (!val) {
      return "Invalid address or contact name";
    }
    if (validate) {
      const result = validate(val);
      if (typeof result === "string") {
        return result;
      }
      if (result === false) {
        return "Invalid address or contact name";
      }
    }
    return undefined;
  };

  return (
    <form.Field
      name={inputName}
      validators={{
        onMount: validateValue,
        onChange: validateValue,
      }}
    >
      {field => (
        <AddressAutocompleteField
          allowUnknown={allowUnknown}
          contacts={contacts}
          field={field}
          inputName={inputName}
          isDisabled={isDisabled}
          isLoading={isLoading}
          keepValid={keepValid}
          label={label}
          onUpdate={onUpdate}
          size={size}
          style={style}
        />
      )}
    </form.Field>
  );
};

const CrossButton = ({ onClick, ...props }: IconProps) => (
  <Icon
    as={XMarkIcon}
    cursor="pointer"
    data-testid="clear-input-button"
    data-maroni-control={onClick ? "Clear address input" : undefined}
    onClick={onClick}
    {...props}
    width="24px"
    height="auto"
  />
);

export const OwnedImplicitAccountsAutocomplete = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>(
  props: BaseProps<T, U>
) => {
  const accounts = useImplicitAccounts().map(account => ({
    name: account.label,
    pkh: account.address.pkh,
  }));

  return <AddressAutocomplete {...props} contacts={accounts} />;
};

export const OwnedAccountsAutocomplete = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>(
  props: BaseProps<T, U>
) => {
  const accounts = useAllAccounts().map(account => ({
    name: account.label,
    pkh: account.address.pkh,
  }));

  return <AddressAutocomplete {...props} contacts={accounts} />;
};

export const BakersAutocomplete = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>(
  props: BaseProps<T, U>
) => {
  const bakers = useBakerList().map(baker => ({
    name: baker.name,
    pkh: baker.address,
  }));

  return <AddressAutocomplete {...props} contacts={bakers} />;
};

export const AvailableSignersAutocomplete = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>(
  props: Omit<BaseProps<T, U>, "allowUnknown"> & { account: Account }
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

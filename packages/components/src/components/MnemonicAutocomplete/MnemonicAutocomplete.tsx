import { Input, type InputProps, ListItem, type ListProps, UnorderedList } from "../../ui";
import { wordlists } from "bip39";
import { useState } from "react";
import { type FieldValues, type Path, type RegisterOptions, useFormContext } from "react-hook-form";

type MnemonicAutocompleteProps<T extends FieldValues, U extends Path<T>> = {
  inputName: U;
  validate?: RegisterOptions<T, U>["validate"];
  listProps?: ListProps;
  inputProps?: InputProps;
};

/**
 * Displays an input with autocomplete for bip39 mnemonic words.
 * It is not a fuzzy-search, it matches only the beginning of the word.
 * Has to be wrapped with FormProvider.
 *
 * @param inputName - name of the input (comes from the form this component is wrapped in)
 * @param validate - optional validation for the value in the input
 * @param inputProps - props for the input
 * @param listProps - props for the list of suggestions
 */
export const MnemonicAutocomplete = <T extends FieldValues, U extends Path<T>>({
  inputName,
  validate,
  inputProps,
  listProps,
}: MnemonicAutocompleteProps<T, U>) => {
  const [hidden, setHidden] = useState(true);

  const { register, watch } = useFormContext<T>();
  const { setValue } = useFormContext<Record<string, string>>();
  const fieldName: string = inputName;

  const rawValue: unknown = watch(inputName);
  const value = typeof rawValue === "string" ? rawValue : "";

  const matching = (wordlists["EN"] ?? []).filter(word => value !== "" && word.startsWith(value));

  const showSuggestions =
    !hidden &&
    matching.length > 0 &&
    // if we found a single match there is no need in the suggestions
    (matching.length > 1 || matching[0] !== value);

  return (
    <>
      <Input
        height="full"
        autoComplete="off"
        data-testid="mnemonic-input"
        onFocus={() => setHidden(false)}
        placeholder="Type here..."
        {...register(inputName, {
          required: "Required",
          ...(validate !== undefined ? { validate } : {}),
          onChange: () => setHidden(false),
          onBlur: () => setHidden(true),
        })}
        {...inputProps}
        data-maroni-control={inputProps?.placeholder ?? "Seed phrase word"}
        data-maroni-private
      />

      {showSuggestions && (
        <UnorderedList data-testid="suggestions" variant="suggestions" {...listProps}>
          {matching.map((word, index) => (
            <ListItem
              key={word}
              zIndex={1}
              paddingTop="2px"
              fontSize="sm"
              fontWeight={600}
              data-testid="suggestion"
              data-maroni-control={`Seed phrase suggestion ${index + 1}`}
              data-maroni-private
              onClick={() => setValue(fieldName, word)}
              onMouseDown={() => setValue(fieldName, word)}
              paddingX="7px"
            >
              {word}
            </ListItem>
          ))}
        </UnorderedList>
      )}
    </>
  );
};

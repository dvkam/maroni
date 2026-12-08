import { useSelector } from "@tanstack/react-form";
import { wordlists } from "bip39";
import { type KeyboardEvent, useState } from "react";

import { Input, type InputProps, ListItem, type ListProps, UnorderedList } from "../ui";

import { useFieldContext } from "./contexts";

export type MnemonicWordFieldProps = {
  inputProps?: InputProps;
  listProps?: ListProps;
};

const ENGLISH_WORDS = wordlists["EN"] ?? [];

export const MnemonicWordField = ({ inputProps, listProps }: MnemonicWordFieldProps) => {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, state => state.value);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const matching = value.length > 0 ? ENGLISH_WORDS.filter(word => word.startsWith(value)) : [];

  const showSuggestions =
    isOpen && matching.length > 0 && (matching.length > 1 || matching[0] !== value);

  const selectWord = (word: string) => {
    field.handleChange(word);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (showSuggestions) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex(prev => (prev + 1) % matching.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex(prev => (prev <= 0 ? matching.length - 1 : prev - 1));
      } else if (event.key === "Enter" && activeIndex >= 0) {
        const selected = matching[activeIndex];
        if (selected !== undefined) {
          event.preventDefault();
          selectWord(selected);
        }
      } else if (event.key === "Escape") {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
    inputProps?.onKeyDown?.(event);
  };

  return (
    <>
      <Input
        height="full"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        data-testid="mnemonic-input"
        placeholder="Type here..."
        spellCheck={false}
        {...inputProps}
        name={field.name}
        value={value}
        onBlur={event => {
          setIsOpen(false);
          setActiveIndex(-1);
          field.handleBlur();
          inputProps?.onBlur?.(event);
        }}
        onChange={event => {
          field.handleChange(event.target.value);
          setIsOpen(true);
          setActiveIndex(-1);
          inputProps?.onChange?.(event);
        }}
        onFocus={event => {
          setIsOpen(true);
          inputProps?.onFocus?.(event);
        }}
        onKeyDown={handleKeyDown}
        data-maroni-control={inputProps?.placeholder ?? "Seed phrase word"}
        data-maroni-private
      />

      {showSuggestions && (
        <UnorderedList
          data-testid="suggestions"
          role="listbox"
          variant="suggestions"
          {...listProps}
        >
          {matching.map((word, index) => (
            <ListItem
              key={word}
              zIndex={1}
              paddingTop="2px"
              fontSize="sm"
              fontWeight={600}
              aria-selected={index === activeIndex}
              data-testid="suggestion"
              data-maroni-control={`Seed phrase suggestion ${index + 1}`}
              data-maroni-private
              onClick={() => selectWord(word)}
              onMouseDown={event => {
                event.preventDefault();
                selectWord(word);
              }}
              paddingX="7px"
              role="option"
            >
              {word}
            </ListItem>
          ))}
        </UnorderedList>
      )}
    </>
  );
};

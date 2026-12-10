import { Button, type ButtonProps } from "@maroni/components/ui";
import { type AnyFieldApi, useFormSelector } from "@maroni/components";

import { useColor } from "../../styles/useColor";
import { useDynamicFormContext } from "../form/useDynamicFormContext";

type RadioButtonsFieldProps<V extends string | number> = {
  field: AnyFieldApi;
  options: V[];
  onSelect?: ((value: V) => void) | undefined;
  buttonProps: Omit<ButtonProps, "onSelect">;
};

const RadioButtonsField = <V extends string | number>({
  field,
  options,
  onSelect,
  buttonProps,
}: RadioButtonsFieldProps<V>) => {
  const color = useColor();
  const currentValue = useFormSelector(field.store, state => state.value);

  return (
    <>
      {options.map(option => {
        const isSelected = currentValue === option;

        return (
          <Button
            key={option}
            width="full"
            borderColor={color("100")}
            borderRadius="4px"
            data-testid={isSelected ? "radio-button-selected" : undefined}
            onClick={() => {
              onSelect?.(option);
              field.handleChange(option);
            }}
            variant={isSelected ? "solid" : "outline"}
            {...buttonProps}
          >
            {option}
          </Button>
        );
      })}
    </>
  );
};

export const RadioButtons = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
  V extends string | number = string,
>({
  options,
  inputName,
  onSelect,
  ...props
}: {
  options: V[];
  inputName: U;
  onSelect?: (value: V) => void;
} & Omit<ButtonProps, "onSelect">) => {
  const form = useDynamicFormContext();

  return (
    <form.Field name={inputName}>
      {field => (
        <RadioButtonsField
          buttonProps={props}
          field={field}
          onSelect={onSelect}
          options={options}
        />
      )}
    </form.Field>
  );
};

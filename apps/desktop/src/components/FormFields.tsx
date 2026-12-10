import { useFieldContext, useFieldError, useFormSelector } from "@maroni/components";
import {
  FormControl,
  type FormControlProps,
  type FormErrorMessageProps,
  Input,
  type InputProps,
  Textarea,
  type TextareaProps,
} from "@maroni/components/ui";

import { FormErrorMessage } from "./FormErrorMessage";

export const validateAddress = (value: string): string | undefined =>
  value.length === 0 ? "Invalid address or contact name" : undefined;

export const validateRequired =
  (message: string) =>
  ({ value }: { value: string }): string | undefined =>
    value.length === 0 ? message : undefined;

export const FormFieldControl = ({ isInvalid, ...props }: FormControlProps) => {
  const { isInvalid: hasFieldError } = useFieldError();
  return <FormControl isInvalid={isInvalid ?? hasFieldError} {...props} />;
};

export const FieldErrorMessage = ({ children, ...props }: FormErrorMessageProps) => {
  const { isVisible, message } = useFieldError();
  if (!isVisible) {
    return null;
  }

  return <FormErrorMessage {...props}>{children ?? message}</FormErrorMessage>;
};

export type FormTextInputProps = Omit<InputProps, "value" | "onChange" | "onBlur" | "name"> & {
  onValueChange?: (value: string) => void;
};

export const FormTextInput = ({ onValueChange, ...props }: FormTextInputProps) => {
  const field = useFieldContext<string>();
  const value = useFormSelector(field.store, state => state.value);

  return (
    <Input
      {...props}
      name={field.name}
      onBlur={() => field.handleBlur()}
      onChange={event => {
        const nextValue = event.target.value;
        field.handleChange(nextValue);
        onValueChange?.(nextValue);
      }}
      value={value}
    />
  );
};

export type FormNumberInputProps = Omit<
  InputProps,
  "value" | "onChange" | "onBlur" | "name" | "type"
>;

export const FormNumberInput = (props: FormNumberInputProps) => {
  const field = useFieldContext<number>();
  const value = useFormSelector(field.store, state => state.value);

  return (
    <Input
      {...props}
      name={field.name}
      onBlur={() => field.handleBlur()}
      onChange={event => {
        const raw = event.target.value;
        field.handleChange(raw === "" ? Number.NaN : Number(raw));
      }}
      type="number"
      value={typeof value === "number" && Number.isFinite(value) ? value : ""}
    />
  );
};

export type FormTextareaProps = Omit<TextareaProps, "value" | "onChange" | "onBlur" | "name"> & {
  onValueChange?: (value: string) => void;
};

export const FormTextarea = ({ onValueChange, ...props }: FormTextareaProps) => {
  const field = useFieldContext<string>();
  const value = useFormSelector(field.store, state => state.value);

  return (
    <Textarea
      {...props}
      name={field.name}
      onBlur={() => field.handleBlur()}
      onChange={event => {
        const nextValue = event.target.value;
        field.handleChange(nextValue);
        onValueChange?.(nextValue);
      }}
      value={value}
    />
  );
};

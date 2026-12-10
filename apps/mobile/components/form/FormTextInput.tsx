import { useSelector } from "@tanstack/react-form";
import { TextInput, type TextInputProps } from "react-native";

import { useFieldContext } from "./contexts";

export type FormTextInputProps = Omit<TextInputProps, "value" | "onChangeText"> & {
  transformText?: (text: string) => string;
};

export const FormTextInput = ({ onBlur, transformText, ...props }: FormTextInputProps) => {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, state => state.value);

  return (
    <TextInput
      {...props}
      onBlur={event => {
        field.handleBlur();
        onBlur?.(event);
      }}
      onChangeText={text => field.handleChange(transformText ? transformText(text) : text)}
      value={value}
    />
  );
};

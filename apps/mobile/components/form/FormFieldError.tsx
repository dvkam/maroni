import { useSelector } from "@tanstack/react-form";
import { StyleSheet, Text, type TextProps } from "react-native";

import { colors, fontSizes } from "../../theme";

import { useFieldContext, useFormContext } from "./contexts";
import { getFieldErrorMessage } from "./fieldErrors";

export type FieldErrorState = {
  isVisible: boolean;
  message: string | undefined;
};

export const useFieldError = (): FieldErrorState => {
  const field = useFieldContext<unknown>();
  const form = useFormContext();
  const message = useSelector(field.store, state => getFieldErrorMessage(state.meta.errors));
  const isTouched = useSelector(field.store, state => state.meta.isTouched || state.meta.isBlurred);
  const hasSubmitted = useSelector(form.store, state => state.submissionAttempts > 0);
  const isVisible = (isTouched || hasSubmitted) && message !== undefined;

  return {
    isVisible,
    message: isVisible ? message : undefined,
  };
};

export type FormFieldErrorProps = TextProps;

export const FormFieldError = ({ children, style, ...props }: FormFieldErrorProps) => {
  const { isVisible, message } = useFieldError();
  if (!isVisible) {
    return null;
  }

  return (
    <Text {...props} style={[styles.errorText, style]}>
      {children ?? message}
    </Text>
  );
};

const styles = StyleSheet.create({
  errorText: {
    fontSize: fontSizes.xs,
    color: colors.danger,
  },
});

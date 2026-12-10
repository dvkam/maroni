import { FormControl, type FormControlProps, FormErrorMessage } from "@maroni/components/ui";
import { getFieldErrorMessage, useFormContext, useFormSelector } from "@maroni/components";
import { type ReactNode } from "react";

type FieldMetaEntry = {
  errors?: readonly unknown[];
  isTouched?: boolean;
  isBlurred?: boolean;
};

export const FormFieldControl = ({
  name,
  errorTestId,
  children,
  ...props
}: FormControlProps & {
  name: string;
  errorTestId?: string;
  children: ReactNode;
}) => {
  const form = useFormContext();
  const errorMessage = useFormSelector(form.store, state => {
    const metaMap = state.fieldMeta as Record<string, FieldMetaEntry | undefined>;
    const meta = metaMap[name];
    if (!meta) {
      return undefined;
    }
    const isVisible =
      Boolean(meta.isTouched) || Boolean(meta.isBlurred) || state.submissionAttempts > 0;
    return isVisible ? getFieldErrorMessage(meta.errors ?? []) : undefined;
  });

  return (
    <FormControl isInvalid={errorMessage !== undefined} {...props}>
      {children}
      {errorMessage !== undefined && (
        <FormErrorMessage data-testid={errorTestId}>{errorMessage}</FormErrorMessage>
      )}
    </FormControl>
  );
};

import { Button, type ButtonProps } from "../ui";

import { useFormContext } from "./contexts";

export type FormSubmitButtonProps = ButtonProps;

export const FormSubmitButton = ({
  isDisabled,
  disabled,
  isLoading,
  type = "submit",
  ...props
}: FormSubmitButtonProps) => {
  const form = useFormContext();

  return (
    <form.Subscribe
      selector={state => [state.canSubmit, state.isSubmitting, state.isValid] as const}
    >
      {([canSubmit, isSubmitting, isValid]) => (
        <Button
          isDisabled={
            Boolean(isDisabled) || Boolean(disabled) || !canSubmit || !isValid || isSubmitting
          }
          isLoading={Boolean(isLoading) || isSubmitting}
          type={type}
          {...props}
        />
      )}
    </form.Subscribe>
  );
};

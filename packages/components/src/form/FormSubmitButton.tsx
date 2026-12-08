import { useSelector } from "@tanstack/react-form";

import { Button, type ButtonProps } from "../ui";

import { useFormContext } from "./contexts";

export type FormSubmitButtonProps = ButtonProps & {
  /**
   * Keep the button disabled while the form is pristine (useful for forms
   * without `onMount` validation whose submit button must stay disabled until
   * the user edits at least one field).
   */
  disableWhenPristine?: boolean;
};

export const FormSubmitButton = ({
  isDisabled,
  disabled,
  isLoading,
  disableWhenPristine = false,
  type = "submit",
  ...props
}: FormSubmitButtonProps) => {
  const form = useFormContext();
  const isFormDisabled = useSelector(
    form.store,
    state =>
      !state.canSubmit ||
      !state.isValid ||
      state.isSubmitting ||
      (disableWhenPristine && state.isPristine)
  );
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  return (
    <Button
      isDisabled={Boolean(isDisabled) || Boolean(disabled) || isFormDisabled}
      isLoading={Boolean(isLoading) || isSubmitting}
      type={type}
      {...props}
    />
  );
};

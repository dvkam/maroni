import { type BaseSyntheticEvent } from "react";
import {
  type FieldValues,
  type SubmitHandler,
  type UseFormProps,
  type UseFormReturn,
  useForm,
} from "react-hook-form";

import { deepMerge, useDynamicDrawerContext, useDynamicModalContext } from "./DynamicDisclosure";

export const useMultiForm = <
  TFieldValues extends FieldValues = FieldValues,
  TContext = unknown,
  TTransformedValues extends FieldValues | undefined = undefined,
>({
  usedIn,
  ...props
}: UseFormProps<TFieldValues, TContext> & { usedIn?: "drawer" | "modal" }): UseFormReturn<
  TFieldValues,
  TContext,
  TTransformedValues
> => {
  const modalContext = useDynamicModalContext();
  const drawerContext = useDynamicDrawerContext();

  const formDefaultValues =
    usedIn === "drawer" ? drawerContext.formValues : modalContext.formValues;

  const form = useForm<TFieldValues, TContext, TTransformedValues>({
    ...props,
    defaultValues: {
      ...props.defaultValues,
      ...formDefaultValues,
    } as NonNullable<UseFormProps<TFieldValues, TContext>["defaultValues"]>,
  });

  const handleSubmit: typeof form.handleSubmit = (onValid, onInvalid) =>
    form.handleSubmit(
      ((submittedValues: TFieldValues, event?: BaseSyntheticEvent) => {
        // update current context values
        deepMerge(formDefaultValues, submittedValues);
        return (onValid as SubmitHandler<TFieldValues>)(submittedValues, event);
      }) as Parameters<typeof form.handleSubmit>[0],
      onInvalid
    );

  return {
    ...form,
    handleSubmit,
  };
};

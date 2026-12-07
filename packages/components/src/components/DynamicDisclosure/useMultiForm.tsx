import { type FieldValues, type UseFormProps, type UseFormReturn, useForm } from "react-hook-form";

import { deepMerge, useDynamicDrawerContext, useDynamicModalContext } from "./DynamicDisclosure";

export const useMultiForm = <TFieldValues extends FieldValues = FieldValues, TContext = unknown>({
  usedIn,
  defaultValues,
  ...props
}: UseFormProps<TFieldValues, TContext> & { usedIn?: "drawer" | "modal" }): UseFormReturn<
  TFieldValues,
  TContext
> => {
  const modalContext = useDynamicModalContext();
  const drawerContext = useDynamicDrawerContext();

  const formDefaultValues =
    usedIn === "drawer" ? drawerContext.formValues : modalContext.formValues;

  const mergedDefaultValues: UseFormProps<TFieldValues, TContext>["defaultValues"] =
    typeof defaultValues === "function"
      ? async (payload?: unknown) =>
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- multi-step modal cache is Record<string, unknown>, cannot narrow to generic TFieldValues
          Object.assign({}, await defaultValues(payload), formDefaultValues) as TFieldValues
      : // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- multi-step modal cache is Record<string, unknown>, cannot narrow to generic DefaultValues<TFieldValues>
        (Object.assign({}, defaultValues, formDefaultValues) as NonNullable<
          UseFormProps<TFieldValues, TContext>["defaultValues"]
        >);

  const form = useForm<TFieldValues, TContext>({
    ...props,
    defaultValues: mergedDefaultValues,
  });

  const handleSubmit: typeof form.handleSubmit = (onValid, onInvalid) =>
    form.handleSubmit((submittedValues, event) => {
      // update current context values
      deepMerge(formDefaultValues, submittedValues);
      return onValid(submittedValues, event);
    }, onInvalid);

  return {
    ...form,
    handleSubmit,
  };
};

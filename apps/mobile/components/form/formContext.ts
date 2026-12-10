import { createFormHook } from "@tanstack/react-form";

import { fieldContext, formContext, useFieldContext, useFormContext } from "./contexts";
import { FormFieldError } from "./FormFieldError";
import { FormTextInput } from "./FormTextInput";

const formHook = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    FormFieldError,
    FormTextInput,
  },
  formComponents: {},
});

export const { useAppForm, withForm, withFieldGroup, useTypedAppFormContext, extendForm } =
  formHook;

export { fieldContext, formContext, useFieldContext, useFormContext };

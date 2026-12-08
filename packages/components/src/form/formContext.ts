import { createFormHook } from "@tanstack/react-form";

import { fieldContext, formContext, useFieldContext, useFormContext } from "./contexts";
import { FormSubmitButton } from "./FormSubmitButton";
import { MnemonicWordField } from "./MnemonicWordField";

const formHook = /* @__PURE__ */ createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    MnemonicWordField,
  },
  formComponents: {
    FormSubmitButton,
  },
});

export const { useAppForm, withForm, withFieldGroup, useTypedAppFormContext, extendForm } =
  formHook;

export { fieldContext, formContext, useFieldContext, useFormContext };

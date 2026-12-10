import { useTypedAppFormContext } from "@maroni/components";

const defaultValues: Record<string, unknown> = {};
const DYNAMIC_FORM_OPTIONS = { defaultValues };

export const useDynamicFormContext = () => useTypedAppFormContext(DYNAMIC_FORM_OPTIONS);

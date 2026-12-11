import {
  FormControl,
  FormErrorMessage,
  FormLabel,
  IconButton,
  Input,
  InputGroup,
  type InputProps,
  InputRightElement,
} from "@maroni/components/ui";
import {
  type AnyFieldApi,
  PasswordStrengthBar,
  getFieldErrorMessage,
  useFormSelector,
  validatePasswordStrength,
} from "@maroni/components";
import { type PasswordCheck } from "@maroni/state";
import { useId, useState } from "react";

import { EyeIcon, EyeOffIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { useDynamicFormContext } from "../form/useDynamicFormContext";

export type PasswordInputProps<
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
> = {
  inputName: U;
  label?: string;
  placeholder?: string;
  required?: string | boolean;
  isStrengthCheckEnabled?: boolean;
  listenTo?: string[];
  validate?: (val: string) => string | boolean | undefined;
  /**
   * For a password the form's submission checks: what the check said is shown at the field
   * until the password is edited.
   */
  check?: PasswordCheck;
} & InputProps & {
    "data-testid"?: string;
  };

const STRENGTH_FAILED = { strengthFailed: true } as const;

type PasswordFieldViewProps = {
  field: AnyFieldApi;
  label: string;
  placeholder: string;
  isStrengthCheckEnabled: boolean;
  check: PasswordCheck | undefined;
  inputProps: InputProps & { "data-testid"?: string };
};

const PasswordFieldView = ({
  field,
  label,
  placeholder,
  isStrengthCheckEnabled,
  check,
  inputProps,
}: PasswordFieldViewProps) => {
  const form = useDynamicFormContext();
  const [showPassword, setShowPassword] = useState(false);
  const color = useColor();
  const errorId = useId();

  const rawValue = useFormSelector(field.store, state => state.value);
  const value = typeof rawValue === "string" ? rawValue : "";
  const isDirty = useFormSelector(field.store, state => state.meta.isDirty);
  const isTouched = useFormSelector(
    field.store,
    state => state.meta.isTouched || state.meta.isBlurred
  );
  const hasErrors = useFormSelector(field.store, state => state.meta.errors.length > 0);
  const errorMessage = useFormSelector(field.store, state =>
    getFieldErrorMessage(state.meta.errors)
  );
  const hasSubmitted = useFormSelector(form.store, state => state.submissionAttempts > 0);

  const showError = (isTouched || hasSubmitted) && hasErrors;
  const submitError = check?.error ?? null;
  const isDescribed = submitError !== null || (showError && errorMessage !== undefined);
  const { onChange, onBlur, ...restInputProps } = inputProps;
  const errorTestId = `${restInputProps["data-testid"]}-error`;

  return (
    <FormControl isInvalid={showError || submitError !== null}>
      <FormLabel>{label}</FormLabel>
      <InputGroup marginTop="12px">
        <Input
          paddingRight="60px"
          color={color("400")}
          fontSize="18px"
          _focusWithin={{
            color: color("900"),
          }}
          aria-describedby={isDescribed ? errorId : undefined}
          aria-label={label}
          autoComplete="off"
          name={field.name}
          placeholder={placeholder}
          type={showPassword ? "text" : "password"}
          value={value}
          {...restInputProps}
          onBlur={event => {
            field.handleBlur();
            onBlur?.(event);
          }}
          onChange={event => {
            field.handleChange(event.target.value);
            check?.clear();
            onChange?.(event);
          }}
          data-maroni-control={label}
          data-maroni-private
        />
        <InputRightElement>
          <IconButton
            color={color("400")}
            aria-label={`${showPassword ? "Hide" : "Show"} ${label}`}
            icon={
              showPassword ? (
                <EyeOffIcon width="24px" data-testid="eye-off-icon" />
              ) : (
                <EyeIcon width="24px" data-testid="eye-icon" />
              )
            }
            onClick={() => setShowPassword(val => !val)}
            type="button"
            variant="unstyled"
          />
        </InputRightElement>
      </InputGroup>
      {submitError !== null ? (
        // Announced once, when the submission ends; it is not about what is being typed.
        <FormErrorMessage id={errorId} aria-live="assertive" data-testid={errorTestId} role="alert">
          {submitError}
        </FormErrorMessage>
      ) : (
        showError &&
        errorMessage !== undefined && (
          <FormErrorMessage id={errorId} data-testid={errorTestId}>
            {errorMessage}
          </FormErrorMessage>
        )
      )}
      {isStrengthCheckEnabled && <PasswordStrengthBar isDirty={isDirty} value={value} />}
    </FormControl>
  );
};

export const PasswordInput = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>({
  inputName,
  label = "Password",
  placeholder = "Enter your password",
  required = "Password is required",
  isStrengthCheckEnabled = false,
  listenTo,
  validate,
  check,
  ...rest
}: PasswordInputProps<T, U>) => {
  const form = useDynamicFormContext();

  const validateValue = ({ value: raw }: { value: unknown }): unknown => {
    const val = typeof raw === "string" ? raw : "";

    if (required !== false && val.length === 0) {
      return typeof required === "string" ? required : "Password is required";
    }

    if (validate) {
      const validationResult = validate(val);
      if (typeof validationResult === "string") {
        return validationResult;
      }
      if (validationResult === false) {
        return "Invalid password";
      }
    }

    if (isStrengthCheckEnabled && validatePasswordStrength(val).error !== undefined) {
      return STRENGTH_FAILED;
    }

    return undefined;
  };

  return (
    <form.Field
      name={inputName}
      validators={{
        ...(listenTo !== undefined ? { onChangeListenTo: listenTo } : {}),
        onMount: validateValue,
        onChange: validateValue,
      }}
    >
      {field => (
        <PasswordFieldView
          check={check}
          field={field}
          inputProps={rest}
          isStrengthCheckEnabled={isStrengthCheckEnabled}
          label={label}
          placeholder={placeholder}
        />
      )}
    </form.Field>
  );
};

export default PasswordInput;

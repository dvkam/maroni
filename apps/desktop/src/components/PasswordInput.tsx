import {
  PasswordStrengthBar,
  useFieldContext,
  useFieldError,
  useFormSelector,
  validatePasswordStrength,
} from "@maroni/components";
import {
  Button,
  type FormControlProps,
  FormLabel,
  Input,
  InputGroup,
  type InputProps,
  InputRightElement,
} from "@maroni/components/ui";
import { type PasswordCheck } from "@maroni/state";
import { useId, useState } from "react";

import { EyeIcon, EyeSlashIcon } from "../assets/icons";
import { FormErrorMessage } from "./FormErrorMessage";
import { FieldErrorMessage, FormFieldControl } from "./FormFields";

export type PasswordValidationOptions = {
  required?: string | false;
  validate?: (val: string) => string | boolean | undefined;
};

// A weak password makes the field invalid without a message of its own:
// the strength checklist under the field already says which rule failed.
const STRENGTH_FAILED = { strengthFailed: true } as const;

export type PasswordFieldError = string | typeof STRENGTH_FAILED;

export const validatePassword = (
  value: string,
  { required = "Password is required", validate }: PasswordValidationOptions = {}
): string | undefined => {
  if (required !== false && value.length === 0) {
    return required;
  }

  if (validate) {
    const validationResult = validate(value);
    if (typeof validationResult === "string") {
      return validationResult;
    }
    if (validationResult === false) {
      return "Invalid password";
    }
  }

  return undefined;
};

export const validateStrongPassword = (
  value: string,
  options: PasswordValidationOptions = {}
): PasswordFieldError | undefined => {
  const error = validatePassword(value, options);
  if (error !== undefined) {
    return error;
  }

  return validatePasswordStrength(value).error === undefined ? undefined : STRENGTH_FAILED;
};

type PasswordInputProps = {
  label?: string;
  placeholder?: string;
  isStrengthCheckEnabled?: boolean;
  onValueChange?: (value: string) => void;
} & Omit<InputProps, "value" | "onChange" | "onBlur" | "name" | "type">;

export const PasswordInput = ({
  label = "Password",
  placeholder = "Enter your password",
  isStrengthCheckEnabled = false,
  onValueChange,
  ...rest
}: PasswordInputProps) => {
  const field = useFieldContext<string>();
  const value = useFormSelector(field.store, state => state.value);
  const isDirty = useFormSelector(field.store, state => state.meta.isDirty);
  const [showPassword, setShowPassword] = useState<boolean>(false);

  return (
    <>
      <FormLabel>{label}</FormLabel>
      <InputGroup marginTop="12px">
        <Input
          aria-label={label}
          autoComplete="off"
          name={field.name}
          onBlur={() => field.handleBlur()}
          onChange={event => {
            field.handleChange(event.target.value);
            onValueChange?.(event.target.value);
          }}
          placeholder={placeholder}
          type={showPassword ? "text" : "password"}
          value={value}
          {...rest}
          data-maroni-control={label}
          data-maroni-private
        />
        <InputRightElement>
          <Button
            aria-label={`${showPassword ? "Hide" : "Show"} ${label}`}
            onClick={() => setShowPassword(val => !val)}
            type="button"
            variant="unstyled"
          >
            {showPassword ? (
              <EyeSlashIcon data-testid="eye-slash-icon" />
            ) : (
              <EyeIcon width="16.5px" data-testid="eye-icon" />
            )}
          </Button>
        </InputRightElement>
      </InputGroup>
      {isStrengthCheckEnabled && <PasswordStrengthBar isDirty={isDirty} value={value} />}
    </>
  );
};

type PasswordFieldProps = Omit<PasswordInputProps, "onValueChange" | "aria-describedby"> & {
  /** The check the form's submission runs this password through. */
  check: PasswordCheck;
  /** Layout of the control around the field, such as its margins. */
  controlProps?: Omit<FormControlProps, "isInvalid">;
  "data-testid"?: string;
};

/**
 * The field of a password that the form's submission checks. Besides its own validation it says
 * what the check said, that the password was wrong or that a wait is running, until the
 * password is edited.
 */
export const PasswordField = ({ check, controlProps, ...inputProps }: PasswordFieldProps) => {
  const { isInvalid, isVisible } = useFieldError();
  const errorId = useId();
  const hasMessage = isVisible || check.error !== null;
  const testId = inputProps["data-testid"];
  const errorTestId = testId === undefined ? {} : { "data-testid": `${testId}-error` };

  return (
    <FormFieldControl {...controlProps} isInvalid={isInvalid || check.error !== null}>
      <PasswordInput
        {...inputProps}
        aria-describedby={hasMessage ? errorId : undefined}
        onValueChange={check.clear}
      />
      {check.error === null ? (
        <FieldErrorMessage id={errorId} {...errorTestId} />
      ) : (
        // Announced once, when the submission ends; it is not about what is being typed.
        <FormErrorMessage id={errorId} aria-live="assertive" role="alert" {...errorTestId}>
          {check.error}
        </FormErrorMessage>
      )}
    </FormFieldControl>
  );
};

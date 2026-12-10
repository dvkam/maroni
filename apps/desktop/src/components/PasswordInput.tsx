import {
  PasswordStrengthBar,
  useFieldContext,
  useFormSelector,
  validatePasswordStrength,
} from "@maroni/components";
import {
  Button,
  FormLabel,
  Input,
  InputGroup,
  type InputProps,
  InputRightElement,
} from "@maroni/components/ui";
import { useState } from "react";

import { EyeIcon, EyeSlashIcon } from "../assets/icons";

export type PasswordValidationOptions = {
  required?: string | false;
  isStrengthCheckEnabled?: boolean;
  validate?: (val: string) => string | boolean | undefined;
};

export const validatePassword = (
  value: string,
  {
    required = "Password is required",
    isStrengthCheckEnabled = false,
    validate,
  }: PasswordValidationOptions = {}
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

  if (isStrengthCheckEnabled) {
    return validatePasswordStrength(value).error;
  }

  return undefined;
};

type PasswordInputProps = {
  label?: string;
  placeholder?: string;
  isStrengthCheckEnabled?: boolean;
} & Omit<InputProps, "value" | "onChange" | "onBlur" | "name" | "type">;

export const PasswordInput = ({
  label = "Password",
  placeholder = "Enter your password",
  isStrengthCheckEnabled = false,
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
          onChange={event => field.handleChange(event.target.value)}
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

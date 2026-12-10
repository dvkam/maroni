import { CheckmarkIcon } from "../assets/icons";
import { PASSWORD_MIN_LENGTH } from "../hooks/usePasswordValidation";
import { List, ListIcon, ListItem, Text } from "../ui";

export type PasswordValidationPath = "minlength" | "uppercase" | "number" | "special";

export type PasswordRequirement = {
  message: string;
  path: PasswordValidationPath;
  passed: boolean;
};

export type PasswordStrengthLabel = "Empty" | "Weak" | "Fair" | "Good" | "Strong";

export type PasswordStrengthResult = {
  score: number;
  label: PasswordStrengthLabel;
  error: string | undefined;
  requirements: PasswordRequirement[];
};

const PASSWORD_RULES: readonly {
  path: PasswordValidationPath;
  message: string;
  test: (value: string) => boolean;
}[] = [
  {
    path: "minlength",
    message: `At least ${PASSWORD_MIN_LENGTH} characters long`,
    test: value => value.length >= PASSWORD_MIN_LENGTH,
  },
  {
    path: "uppercase",
    message: "At least one uppercase letter",
    test: value => /[A-Z]/.test(value),
  },
  {
    path: "number",
    message: "At least one number",
    test: value => /\d/.test(value),
  },
  {
    path: "special",
    message: 'At least one special character: !@#$%^&*(),.?":{}|<>',
    test: value => /[!@#$%^&*(),.?":{}|<>]/.test(value),
  },
];

const scoreToLabel = (value: string, score: number): PasswordStrengthLabel => {
  if (value.length === 0) {
    return "Empty";
  }
  switch (score) {
    case 4:
      return "Strong";
    case 3:
      return "Good";
    case 2:
      return "Fair";
    default:
      return "Weak";
  }
};

export const validatePasswordStrength = (value: string): PasswordStrengthResult => {
  const requirements: PasswordRequirement[] = PASSWORD_RULES.map(rule => ({
    path: rule.path,
    message: rule.message,
    passed: rule.test(value),
  }));

  const score = requirements.filter(requirement => requirement.passed).length;
  const firstFailed = requirements.find(requirement => !requirement.passed);
  const error = value.length === 0 ? "Password is required" : firstFailed?.message;

  return {
    score,
    label: scoreToLabel(value, score),
    error,
    requirements,
  };
};

export type PasswordStrengthBarProps = {
  value: string;
  isDirty?: boolean;
};

export const PasswordStrengthBar = ({ value, isDirty = true }: PasswordStrengthBarProps) => {
  const requirements =
    isDirty && value.length > 0
      ? validatePasswordStrength(value).requirements
      : PASSWORD_RULES.map(rule => ({
          path: rule.path,
          message: rule.message,
          passed: false,
        }));

  return (
    <List marginTop="12px" spacing="8px">
      {requirements.map(({ message, path, passed }) => (
        <ListItem
          key={path}
          alignItems="flex-start"
          display="flex"
          data-testid={`${path}-${passed ? "passed" : "failed"}`}
        >
          <ListIcon as={CheckmarkIcon} boxSize="18px" color={passed ? "green" : "gray.400"} />
          <Text color="gray.700" size="md">
            {message}
          </Text>
        </ListItem>
      ))}
    </List>
  );
};

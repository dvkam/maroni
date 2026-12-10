export type FieldErrorMeta = {
  isTouched: boolean;
  isBlurred?: boolean;
  errors: readonly unknown[];
};

const isErrorWithMessage = (value: unknown): value is { message: string } =>
  typeof value === "object" &&
  value !== null &&
  "message" in value &&
  typeof value.message === "string";

export const getFieldErrorMessage = (errors: readonly unknown[]): string | undefined => {
  for (const error of errors) {
    if (typeof error === "string" && error.length > 0) {
      return error;
    }
    if (isErrorWithMessage(error) && error.message.length > 0) {
      return error.message;
    }
  }
  return undefined;
};

export const hasVisibleFieldError = (meta: FieldErrorMeta, submissionAttempts = 0): boolean =>
  (meta.isTouched || meta.isBlurred === true || submissionAttempts > 0) &&
  getFieldErrorMessage(meta.errors) !== undefined;

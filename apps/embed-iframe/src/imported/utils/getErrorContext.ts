type ErrorContext = {
  timestamp: string;
  description: string;
  stacktrace: string;
};

export const getErrorContext = (error: unknown): ErrorContext => {
  let description = "Something went wrong";
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    description = error.message;
  } else if (typeof error === "string") {
    description = error;
  }

  let stacktrace = "";
  if (
    typeof error === "object" &&
    error !== null &&
    "stack" in error &&
    typeof error.stack === "string"
  ) {
    stacktrace = error.stack;
  }

  return {
    timestamp: new Date().toISOString(),
    description,
    stacktrace,
  };
};

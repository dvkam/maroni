import { type ErrorContext, getErrorContext } from "./ErrorContext";

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogContext = Record<string, unknown>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  trackEvent?(eventName: string, properties?: LogContext): void;
  trackView?(path: string): void;
}

const noop = () => {};

export const noopLogger: Logger = {
  debug: noop,
  info: noop,
  warn: noop,
  error: noop,
  trackEvent: noop,
  trackView: noop,
};

let activeLogger: Logger = noopLogger;

export const getLogger = (): Logger => activeLogger;

export const setLogger = (logger: Logger): void => {
  activeLogger = logger;
};

export const resetLogger = (): void => {
  activeLogger = noopLogger;
};

export const createErrorContextLogger = (onError: (context: ErrorContext) => void): Logger => ({
  debug: noop,
  info: noop,
  warn: noop,
  error: (message, context) => {
    const rawError = context?.["error"] ?? new Error(message);
    const errorContext = getErrorContext(rawError);
    const stacktrace =
      typeof context?.["stacktrace"] === "string" ? context["stacktrace"] : errorContext.stacktrace;
    onError({
      ...errorContext,
      description: message || errorContext.description,
      stacktrace,
    });
  },
  trackEvent: noop,
  trackView: noop,
});

export const createCompositeLogger = (sinks: readonly Logger[]): Logger => {
  const safeCall = (fn: () => void) => {
    try {
      fn();
    } catch {
      // Isolate logger sink failures so telemetry/logging never breaks app flows.
    }
  };

  return {
    debug: (message, context) => {
      for (const sink of sinks) {
        safeCall(() => sink.debug(message, context));
      }
    },
    info: (message, context) => {
      for (const sink of sinks) {
        safeCall(() => sink.info(message, context));
      }
    },
    warn: (message, context) => {
      for (const sink of sinks) {
        safeCall(() => sink.warn(message, context));
      }
    },
    error: (message, context) => {
      for (const sink of sinks) {
        safeCall(() => sink.error(message, context));
      }
    },
    trackEvent: (eventName, properties) => {
      for (const sink of sinks) {
        safeCall(() => sink.trackEvent?.(eventName, properties));
      }
    },
    trackView: path => {
      for (const sink of sinks) {
        safeCall(() => sink.trackView?.(path));
      }
    },
  };
};

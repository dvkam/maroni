import { type BeaconErrorType } from "@ecadlabs/beacon-types";
import { type MichelsonV1ExpressionBase, type TezosGenericOperationError } from "@taquito/rpc";
import { type TezosOperationError, type TezosOperationErrorWithMessage } from "@taquito/taquito";
import { type ErrorResponse } from "@walletconnect/jsonrpc-utils";
import { type SessionTypes } from "@walletconnect/types";

import { TezosRpcErrors } from "./TezosRpcErrors";

export type ErrorContext = {
  timestamp: string;
  /**
   * The whole text for the error log, technical detail included. A screen shows `message` and
   * `detail` instead.
   */
  description: string;
  /** What went wrong, in a plain sentence a screen can show on its own. */
  message: string;
  /**
   * The technical detail behind `message`, such as the node's error or the address and status
   * of a request that failed. A screen keeps it apart from the sentence: collapsed, or on a
   * second, smaller line.
   */
  detail?: string;
  stacktrace: string;
  technicalDetails: unknown;
  code: number;
  data?: unknown;
};

export class CustomError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomError";
  }
}

export class BeaconError extends CustomError {
  errorType: BeaconErrorType;
  constructor(message: string, errorType: BeaconErrorType) {
    super(message);
    this.name = "BeaconError";
    this.errorType = errorType;
  }
}

export class WalletConnectError extends CustomError {
  code: WcErrorCode;
  context?: string | number | undefined;
  constructor(
    message: string,
    code: WcErrorCode,
    session: SessionTypes.Struct | null,
    context?: string | number
  ) {
    const dappName = session?.peer.metadata.name ?? "unknown";
    super(session ? `Request from ${dappName} is rejected. ${message}` : message);
    this.name = "WalletConnectError";
    this.code = code;
    this.context = context;
  }
}

export enum WcErrorCode {
  // JSON-RPC reserved error codes

  PARSE_ERROR = -32700,
  INVALID_REQUEST = -32600,
  METHOD_NOT_FOUND = -32601,
  INVALID_PARAMS = -32602,
  INTERNAL_ERROR = -32603,

  // Application-specific errors (codes >= 0 for clarity)
  USER_REJECTED = 4001,
  UNSUPPORTED_CHAINS = 4002,
  METHOD_UNSUPPORTED = 4003,
  SESSION_NOT_FOUND = 4004,
  MISSING_ACCOUNT_IN_REQUEST = 4005,
  INTERNAL_SIGNER_IS_MISSING = 4006,
  SIGNER_ADDRESS_NOT_REVEALED = 4007,
  UNKNOWN_CURVE_FOR_PUBLIC_KEY = 4008,
  REJECTED_BY_CHAIN = 4009,
  DELEGATE_UNCHANGED = 4010,
  DAPP_NOTIFICATION_FAILED = 4011,
  WALLET_BUSY = 4012,

  UNKNOWN_ERROR = 4100,
}

// Converts a known L1 error message to a more user-friendly one
export const getTezErrorMessage = (err: string): string | undefined => {
  // Predefined errors with custom messages
  if (err.includes("subtraction_underflow")) {
    return "Insufficient balance, please make sure you have enough funds.";
  } else if (err.includes("contract.non_existing_contract")) {
    return "Contract does not exist, please check if the correct network is selected.";
  } else if (err.includes("staking_to_delegate_that_refuses_external_staking")) {
    return "The baker you are trying to stake to does not accept external staking.";
  } else if (err.includes("empty_implicit_delegated_contract")) {
    return "Emptying an implicit delegated account is not allowed. End delegation before trying again.";
  } else if (err.includes("delegate.unchanged")) {
    return "The delegate is unchanged. Delegation to this address is already done.";
  } else if (err.includes("contract.manager.unregistered_delegate")) {
    return "The provided delegate address is not registered as a delegate. Verify the delegate address and ensure it is active.";
  } else if (err.includes("michelson_v1.script_rejected")) {
    return "The contract code failed to run. Please check the contract.";
  }

  // Fallback: Search in TezosRpcErrors
  for (const [key, { description }] of Object.entries(TezosRpcErrors)) {
    if (err.includes(key)) {
      return description;
    }
  }

  return undefined;
};

// `contract.balance_too_low` and `tez.subtraction_underflow` are about tez, for an implicit
// account as for a contract: the generated description speaks of "tokens".
const NOT_ENOUGH_TEZ = "This account doesn't have enough tez for this amount and the fees.";

/**
 * The plain sentence for a node error, found by its id anywhere in `err`, or undefined when the
 * error is not one the node gives.
 */
export const getNodeErrorSentence = (err: string): string | undefined =>
  err.includes("balance_too_low") || err.includes("subtraction_underflow")
    ? NOT_ENOUGH_TEZ
    : getTezErrorMessage(err);

// What a request that failed means for the person, by its HTTP status. The address and the
// status go in the detail.
const httpErrorSentence = (status: number): string =>
  status === 408 || status === 429 || status >= 500
    ? "The network couldn't handle the request. Try again in a moment."
    : "The network refused the request. Try again later.";

export const getHttpErrorMessage = (status: number): string => {
  const defaultAction = "Please try again later or contact support.";
  const httpErrorDescriptions: { [key: number]: string } = {
    400: "Bad Request - The server could not understand the request. Please check your input and try again.",
    401: "Unauthorized - Authentication is required or has failed. Please log in and try again.",
    403: "Forbidden - You do not have permission to access the requested resource. Contact support if you believe this is an error.",
    404: `Not Found - The requested resource could not be found. ${defaultAction}`,
    405: `Method Not Allowed - The HTTP method is not supported by the resource. ${defaultAction}`,
    408: "Request Timeout - The server timed out waiting for the request. Please check your network connection and try again.",
    409: `Conflict - There is a conflict with the current state of the resource. ${defaultAction}`,
    410: `Gone - The resource is no longer available. It may have been removed or retired. ${defaultAction}`,
    500: `Internal Server Error - An unexpected error occurred on the server. ${defaultAction}`,
    501: "Not Implemented - The server does not support the functionality required to fulfill the request. Contact support for assistance.",
    502: "Bad Gateway - The server received an invalid response from the upstream server. Please try again later.",
    503: `Service Unavailable - The server is temporarily unable to handle the request. ${defaultAction}`,
    504: "Gateway Timeout - The server did not receive a timely response from the upstream server. Check your network and try again.",
  };

  return (
    httpErrorDescriptions[status] ??
    `Unknown Error - Status code: ${status}. Please try again later or contact support.`
  );
};

function stripHtmlTags(html: string): string {
  const withoutScripts = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  return withoutScripts
    .replace(/<[^>]*>/g, "")
    .replace(/[\r\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const isTezosOperationError = (error: unknown): error is TezosOperationError => {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const candidate = error as { errors?: unknown; lastError?: unknown };
  if (!Array.isArray(candidate.errors)) {
    return false;
  }
  return (
    typeof candidate.lastError === "object" &&
    candidate.lastError !== null &&
    typeof (candidate.lastError as { id?: unknown }).id === "string"
  );
};

const isTezosOperationErrorWithMessage = (
  error: TezosGenericOperationError
): error is TezosOperationErrorWithMessage => "with" in error;

const getObjectProperty = (obj: object, key: string): unknown =>
  key in obj ? Reflect.get(obj, key) : undefined;

export const getErrorContext = (error: unknown, silent: boolean = false): ErrorContext => {
  const defaultDescription =
    "Something went wrong. Please try again. Contact support if the issue persists.";
  let description = defaultDescription;
  let message: string | undefined = undefined;
  let detail: string | undefined = undefined;
  let technicalDetails: unknown = undefined;
  let code: WcErrorCode | number = WcErrorCode.INTERNAL_ERROR;
  const errorObject = typeof error === "object" && error !== null ? error : null;
  const rawMessage = errorObject ? getObjectProperty(errorObject, "message") : undefined;
  const errorMessage =
    typeof error === "string" ? error : typeof rawMessage === "string" ? rawMessage : "";

  let stacktrace = "";
  const rawStack = errorObject ? getObjectProperty(errorObject, "stack") : undefined;
  if (typeof rawStack === "string") {
    stacktrace = rawStack;
  } else if (typeof error === "string") {
    technicalDetails = error;
  }

  const rawStatus = errorObject ? getObjectProperty(errorObject, "status") : undefined;
  const rawUrl = errorObject ? getObjectProperty(errorObject, "url") : undefined;

  if (error instanceof BeaconError) {
    description = errorMessage;
  } else if (error instanceof WalletConnectError) {
    code = error.code;
    description = errorMessage;
    technicalDetails = error.context;
  } else if (error instanceof CustomError) {
    description = errorMessage;
  } else if (isTezosOperationError(error)) {
    code = WcErrorCode.REJECTED_BY_CHAIN;
    const lastError = error.lastError;
    description =
      "Rejected by chain. " +
      (getTezErrorMessage(lastError.id) ?? "") +
      "\nDetails: " +
      errorMessage;
    if (isTezosOperationErrorWithMessage(lastError)) {
      const failswith: MichelsonV1ExpressionBase = lastError.with;
      technicalDetails = [lastError.id, { with: failswith }];
    } else {
      technicalDetails = [lastError.id];
    }
    message = getNodeErrorSentence(lastError.id) ?? "The network refused this operation.";
    detail =
      errorMessage === "" || errorMessage.includes(lastError.id)
        ? lastError.id
        : `${lastError.id}: ${errorMessage}`;
  } else if (typeof rawStatus === "number" && typeof rawUrl === "string") {
    // HttpErrorResponse exception has these fields. Since we need the fields only, we can use them directly.
    const httpError = getHttpErrorMessage(rawStatus);
    const plainMessage = stripHtmlTags(errorMessage);
    description = `HTTP request failed for ${rawUrl} (${rawStatus}) ${httpError}`;
    code = rawStatus;
    if (code === 500) {
      description = `${description}\nDetails: ${plainMessage}`;
    }
    technicalDetails = [rawStatus, httpError, rawUrl, plainMessage];
    // A node that refuses an operation answers with an HTTP error whose body names the reason.
    message = getNodeErrorSentence(plainMessage) ?? httpErrorSentence(rawStatus);
    detail = `HTTP ${rawStatus} from ${rawUrl}${plainMessage === "" ? "" : `: ${plainMessage}`}`;
  } else if (
    error instanceof Error ||
    (errorObject !== null && Object.prototype.hasOwnProperty.call(errorObject, "message"))
  ) {
    description = getTezErrorMessage(errorMessage) ?? defaultDescription;
    message = getNodeErrorSentence(errorMessage) ?? defaultDescription;
    technicalDetails = errorMessage;
    detail = errorMessage === "" ? undefined : errorMessage;
  } else if (typeof error === "string" && error !== "") {
    detail = error;
  }

  if (!silent) {
    console.error("Request failed", code, description, technicalDetails, error);
  }

  return {
    timestamp: new Date().toISOString(),
    description,
    message: message ?? description,
    ...(detail === undefined ? {} : { detail }),
    stacktrace,
    technicalDetails,
    code,
  };
};

export const getWcErrorResponse = (error: unknown): ErrorResponse => {
  const context = getErrorContext(error);
  const data = typeof context.technicalDetails === "string" ? context.technicalDetails : undefined;
  const response: ErrorResponse = {
    code: context.code,
    message: context.description,
    ...(data !== undefined ? { data } : {}),
  };
  return response;
};

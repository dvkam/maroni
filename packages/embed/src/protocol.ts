import {
  type PartialTezosOperation,
  SigningType,
  TezosOperationType,
} from "@ecadlabs/beacon-types";

export type LogsLevel = "none" | "info" | "warn" | "error";

export type Theme = "light" | "dark";

export type Network = "mainnet" | "ghostnet";

export type TypeOfLogin = "google" | "reddit" | "twitter" | "facebook";

export interface MaroniIframeConfig {
  network: Network;
  loginOptions?: TypeOfLogin[] | undefined;
  theme?: Theme | undefined;
  logsLevel?: LogsLevel | undefined;
}

export interface MaroniEmbedConfig extends MaroniIframeConfig {
  iframeParent?: HTMLElement | undefined;
  iframeUrl?: string | undefined;
  useLocalEmbedIframe?: boolean | undefined;
  timeoutMs?: number | undefined;
}

export interface UserData {
  pk: string;
  pkh: string;
  typeOfLogin: TypeOfLogin;
  id: string;
  name?: string | undefined;
  emailAddress?: string | undefined;
  imageUrl?: string | undefined;
}

export type RequestType =
  | "config_request"
  | "login_request"
  | "logout_request"
  | "operation_request"
  | "sign_request";

export type ResponseType =
  | "init_complete"
  | "config_response"
  | "login_response"
  | "logout_response"
  | "computation_completed_response"
  | "operation_response"
  | "sign_response";

export interface FailedResponse {
  type: ResponseType;
  error: string;
  errorMessage?: string | undefined;
}

export interface InitResponse {
  type: "init_complete";
  userData?: UserData | undefined;
}

export interface ConfigRequest {
  type: "config_request";
  config: MaroniIframeConfig;
}

export interface ConfigResponse {
  type: "config_response";
}

export interface LoginRequest {
  type: "login_request";
}

export interface LoginResponse extends UserData {
  type: "login_response";
}

export interface LogoutRequest {
  type: "logout_request";
}

export interface LogoutResponse {
  type: "logout_response";
}

export interface ComputationCompletedResponse {
  type: "computation_completed_response";
}

export interface OperationRequest {
  type: "operation_request";
  operations: PartialTezosOperation[];
}

export interface OperationResponse {
  type: "operation_response";
  opHash: string;
}

export interface SignRequest {
  type: "sign_request";
  signingType: SigningType;
  payload: string;
}

export interface SignResponse {
  type: "sign_response";
  signingType: SigningType;
  signature: string;
}

export type RequestMessage =
  | ConfigRequest
  | LoginRequest
  | LogoutRequest
  | OperationRequest
  | SignRequest;

export type SuccessResponseMessage =
  | InitResponse
  | ConfigResponse
  | LoginResponse
  | LogoutResponse
  | ComputationCompletedResponse
  | OperationResponse
  | SignResponse;

export type ResponseMessage = SuccessResponseMessage | FailedResponse;

const SIGNING_TYPES = new Set<string>(Object.values(SigningType));
const OPERATION_KINDS = new Set<string>(Object.values(TezosOperationType));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOptionalString = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

const isNetwork = (value: unknown): value is Network => value === "mainnet" || value === "ghostnet";

const isTypeOfLogin = (value: unknown): value is TypeOfLogin =>
  value === "google" || value === "reddit" || value === "twitter" || value === "facebook";

const isTheme = (value: unknown): value is Theme => value === "light" || value === "dark";

const isLogsLevel = (value: unknown): value is LogsLevel =>
  value === "none" || value === "info" || value === "warn" || value === "error";

const isSigningType = (value: unknown): value is SigningType =>
  typeof value === "string" && SIGNING_TYPES.has(value);

const isResponseType = (value: unknown): value is ResponseType =>
  value === "init_complete" ||
  value === "config_response" ||
  value === "login_response" ||
  value === "logout_response" ||
  value === "computation_completed_response" ||
  value === "operation_response" ||
  value === "sign_response";

const isPartialTezosOperation = (value: unknown): value is PartialTezosOperation =>
  isRecord(value) && typeof value["kind"] === "string" && OPERATION_KINDS.has(value["kind"]);

const parseIframeConfig = (value: unknown): MaroniIframeConfig | null => {
  if (!isRecord(value)) {
    return null;
  }
  const network = value["network"];
  if (!isNetwork(network)) {
    return null;
  }
  const rawLoginOptions = value["loginOptions"];
  let loginOptions: TypeOfLogin[] | undefined;
  if (rawLoginOptions !== undefined) {
    if (!Array.isArray(rawLoginOptions) || !rawLoginOptions.every(isTypeOfLogin)) {
      return null;
    }
    loginOptions = rawLoginOptions;
  }
  const theme = value["theme"];
  if (theme !== undefined && !isTheme(theme)) {
    return null;
  }
  const logsLevel = value["logsLevel"];
  if (logsLevel !== undefined && !isLogsLevel(logsLevel)) {
    return null;
  }
  return {
    network,
    ...(loginOptions !== undefined ? { loginOptions } : {}),
    ...(theme !== undefined ? { theme } : {}),
    ...(logsLevel !== undefined ? { logsLevel } : {}),
  };
};

const parseJsonObject = (raw: unknown): Record<string, unknown> | null => {
  if (typeof raw !== "string") {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const MATCHING_RESPONSE_TYPES: Record<RequestType, ResponseType> = {
  config_request: "config_response",
  login_request: "login_response",
  logout_request: "logout_response",
  operation_request: "operation_response",
  sign_request: "sign_response",
};

export const toMatchingResponseType = (type: RequestType): ResponseType =>
  MATCHING_RESPONSE_TYPES[type];

export const isUserData = (value: unknown): value is UserData =>
  isRecord(value) &&
  typeof value["pk"] === "string" &&
  typeof value["pkh"] === "string" &&
  isTypeOfLogin(value["typeOfLogin"]) &&
  typeof value["id"] === "string" &&
  isOptionalString(value["name"]) &&
  isOptionalString(value["emailAddress"]) &&
  isOptionalString(value["imageUrl"]);

const toUserData = (value: UserData): UserData => ({
  pk: value.pk,
  pkh: value.pkh,
  typeOfLogin: value.typeOfLogin,
  id: value.id,
  ...(value.name !== undefined ? { name: value.name } : {}),
  ...(value.emailAddress !== undefined ? { emailAddress: value.emailAddress } : {}),
  ...(value.imageUrl !== undefined ? { imageUrl: value.imageUrl } : {}),
});

export const isFailedResponse = (value: unknown): value is FailedResponse =>
  isRecord(value) &&
  isResponseType(value["type"]) &&
  typeof value["error"] === "string" &&
  isOptionalString(value["errorMessage"]);

export const parseRequestMessage = (raw: unknown): RequestMessage | null => {
  const parsed = parseJsonObject(raw);
  if (parsed === null) {
    return null;
  }
  switch (parsed["type"]) {
    case "config_request": {
      const config = parseIframeConfig(parsed["config"]);
      return config !== null ? { type: "config_request", config } : null;
    }
    case "login_request":
      return { type: "login_request" };
    case "logout_request":
      return { type: "logout_request" };
    case "operation_request": {
      const operations = parsed["operations"];
      if (!Array.isArray(operations) || !operations.every(isPartialTezosOperation)) {
        return null;
      }
      return { type: "operation_request", operations };
    }
    case "sign_request": {
      const signingType = parsed["signingType"];
      const payload = parsed["payload"];
      if (!isSigningType(signingType) || typeof payload !== "string") {
        return null;
      }
      return { type: "sign_request", signingType, payload };
    }
    default:
      return null;
  }
};

export const parseResponseMessage = (raw: unknown): ResponseMessage | null => {
  const parsed = parseJsonObject(raw);
  if (parsed === null) {
    return null;
  }
  if (isFailedResponse(parsed)) {
    return {
      type: parsed.type,
      error: parsed.error,
      ...(parsed.errorMessage !== undefined ? { errorMessage: parsed.errorMessage } : {}),
    };
  }
  switch (parsed["type"]) {
    case "init_complete": {
      const rawUserData = parsed["userData"];
      if (rawUserData === undefined) {
        return { type: "init_complete" };
      }
      return isUserData(rawUserData)
        ? { type: "init_complete", userData: toUserData(rawUserData) }
        : null;
    }
    case "config_response":
      return { type: "config_response" };
    case "login_response":
      return isUserData(parsed) ? { type: "login_response", ...toUserData(parsed) } : null;
    case "logout_response":
      return { type: "logout_response" };
    case "computation_completed_response":
      return { type: "computation_completed_response" };
    case "operation_response":
      return typeof parsed["opHash"] === "string"
        ? { type: "operation_response", opHash: parsed["opHash"] }
        : null;
    case "sign_response": {
      const signingType = parsed["signingType"];
      const signature = parsed["signature"];
      if (!isSigningType(signingType) || typeof signature !== "string") {
        return null;
      }
      return { type: "sign_response", signingType, signature };
    }
    default:
      return null;
  }
};

import type { Network, ResponseMessage, UserData } from "@maroni/embed";
import { type SocialAccount } from "@maroni/core";
import { MAINNET, SHADOWNET } from "@maroni/tezos";

let establishedTargetOrigin: string | null = null;

const isValidOrigin = (origin: string): boolean => {
  if (origin === "" || origin === "null" || origin === "*") {
    return false;
  }
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.origin === origin
    );
  } catch {
    return false;
  }
};

export const setResponseTargetOrigin = (origin: string) => {
  establishedTargetOrigin = isValidOrigin(origin) ? origin : null;
};

export const sendResponse = (response: ResponseMessage, explicitOrigin?: string) => {
  if (response.type === "init_complete") {
    window.parent.postMessage(
      JSON.stringify({ type: "init_complete" }),
      establishedTargetOrigin ?? "*"
    );
    return;
  }

  const targetOrigin =
    explicitOrigin !== undefined && isValidOrigin(explicitOrigin)
      ? explicitOrigin
      : establishedTargetOrigin;
  if (targetOrigin === null) {
    return;
  }
  window.parent.postMessage(JSON.stringify(response), targetOrigin);
};

export const sendLoginErrorResponse = (errorMessage: string) => {
  sendResponse({
    type: "login_response",
    error: "login_failed",
    errorMessage,
  });
};

export const sendComputationErrorResponse = (errorMessage: string) => {
  sendResponse({
    type: "computation_completed_response",
    error: "operation_failed",
    errorMessage,
  });
};

export const sendOperationErrorResponse = (errorMessage: string) => {
  sendResponse({
    type: "operation_response",
    error: "operation_failed",
    errorMessage,
  });
};

export const sendSignPayloadErrorResponse = (errorMessage: string) => {
  sendResponse({
    type: "sign_response",
    error: "sign_failed",
    errorMessage,
  });
};

export const toTezosNetwork = (network: Network) => {
  switch (network) {
    // "ghostnet" is kept as the client-facing testnet value in @maroni/embed,
    // but ghostnet itself was sunset in May 2026 — shadownet is its successor
    case "ghostnet":
      return SHADOWNET;
    case "mainnet":
      return MAINNET;
    default:
      return SHADOWNET;
  }
};

export const toSocialAccount = (userData: UserData): SocialAccount => ({
  label: userData.id,
  type: "social",
  idp: userData.typeOfLogin,
  address: {
    type: "implicit",
    pkh: userData.pkh,
  },
  pk: userData.pk,
});

import { SigningType, TezosOperationType } from "@ecadlabs/beacon-types";

import {
  isFailedResponse,
  isUserData,
  parseRequestMessage,
  parseResponseMessage,
  toMatchingResponseType,
} from "./protocol";

const validUser = {
  pk: "edpkTestKey",
  pkh: "tz1TestAddress",
  typeOfLogin: "google" as const,
  id: "user-123",
  name: "Alice",
};

describe("protocol", () => {
  test("maps each request type to its matching response type", () => {
    expect(toMatchingResponseType("config_request")).toBe("config_response");
    expect(toMatchingResponseType("login_request")).toBe("login_response");
    expect(toMatchingResponseType("logout_request")).toBe("logout_response");
    expect(toMatchingResponseType("operation_request")).toBe("operation_response");
    expect(toMatchingResponseType("sign_request")).toBe("sign_response");
  });

  test("parses valid request messages and rejects malformed payloads", () => {
    expect(
      parseRequestMessage(
        JSON.stringify({
          type: "config_request",
          config: { network: "ghostnet", theme: "dark", loginOptions: ["google", "twitter"] },
        })
      )
    ).toEqual({
      type: "config_request",
      config: { network: "ghostnet", theme: "dark", loginOptions: ["google", "twitter"] },
    });

    expect(
      parseRequestMessage(
        JSON.stringify({
          type: "operation_request",
          operations: [
            { kind: TezosOperationType.TRANSACTION, destination: "tz1dest", amount: "10" },
          ],
        })
      )
    ).toEqual({
      type: "operation_request",
      operations: [{ kind: TezosOperationType.TRANSACTION, destination: "tz1dest", amount: "10" }],
    });

    expect(
      parseRequestMessage(
        JSON.stringify({
          type: "sign_request",
          signingType: SigningType.RAW,
          payload: "0501",
        })
      )
    ).toEqual({
      type: "sign_request",
      signingType: SigningType.RAW,
      payload: "0501",
    });

    expect(parseRequestMessage(null)).toBeNull();
    expect(parseRequestMessage({ type: "login_request" })).toBeNull();
    expect(parseRequestMessage("not-json")).toBeNull();
    expect(parseRequestMessage(JSON.stringify({ type: "unknown_request" }))).toBeNull();
    expect(
      parseRequestMessage(JSON.stringify({ type: "config_request", config: { network: "evil" } }))
    ).toBeNull();
    expect(
      parseRequestMessage(
        JSON.stringify({
          type: "config_request",
          config: { network: "mainnet", loginOptions: ["invalid_provider"] },
        })
      )
    ).toBeNull();
    expect(
      parseRequestMessage(
        JSON.stringify({ type: "operation_request", operations: [{ kind: "not_a_kind" }] })
      )
    ).toBeNull();
    expect(
      parseRequestMessage(
        JSON.stringify({ type: "sign_request", signingType: "invalid", payload: "0501" })
      )
    ).toBeNull();
  });

  test("parses valid response and failure messages and rejects malformed payloads", () => {
    expect(parseResponseMessage(JSON.stringify({ type: "init_complete" }))).toEqual({
      type: "init_complete",
    });

    // init_complete must never carry userData
    expect(
      parseResponseMessage(JSON.stringify({ type: "init_complete", userData: validUser }))
    ).toEqual({ type: "init_complete" });

    expect(
      parseResponseMessage(JSON.stringify({ type: "config_response", userData: validUser }))
    ).toEqual({ type: "config_response", userData: validUser });

    expect(parseResponseMessage(JSON.stringify({ type: "login_response", ...validUser }))).toEqual({
      type: "login_response",
      ...validUser,
    });

    expect(
      parseResponseMessage(
        JSON.stringify({
          type: "sign_response",
          signingType: SigningType.MICHELINE,
          signature: "edsigTest",
        })
      )
    ).toEqual({
      type: "sign_response",
      signingType: SigningType.MICHELINE,
      signature: "edsigTest",
    });

    const failure = parseResponseMessage(
      JSON.stringify({
        type: "login_response",
        error: "login_failed",
        errorMessage: "User cancelled",
      })
    );
    expect(failure).toEqual({
      type: "login_response",
      error: "login_failed",
      errorMessage: "User cancelled",
    });
    expect(isFailedResponse(failure)).toBe(true);

    expect(isUserData(validUser)).toBe(true);
    expect(isUserData({ ...validUser, typeOfLogin: "github" })).toBe(false);
    expect(parseResponseMessage("invalid-json")).toBeNull();
    expect(parseResponseMessage(123)).toBeNull();
    expect(
      parseResponseMessage(JSON.stringify({ type: "config_response", userData: { pk: 1 } }))
    ).toBeNull();
    expect(parseResponseMessage(JSON.stringify({ type: "operation_response" }))).toBeNull();
    expect(
      parseResponseMessage(
        JSON.stringify({ type: "sign_response", signingType: "bogus", signature: "edsig" })
      )
    ).toBeNull();
  });
});

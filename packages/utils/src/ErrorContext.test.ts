import { TezosOperationError, type TezosOperationErrorWithMessage } from "@taquito/taquito";

import {
  CustomError,
  WalletConnectError,
  WcErrorCode,
  getErrorContext,
  getHttpErrorMessage,
  getTezErrorMessage,
  getWcErrorResponse,
} from "./ErrorContext";

describe("getErrorContext", () => {
  it("should handle error object with message and stack", () => {
    const error = {
      message: "some error message",
      stack: "some stacktrace",
    };

    const context = getErrorContext(error);

    expect(context.technicalDetails).toBe("some error message");
    expect(context.stacktrace).toBe("some stacktrace");
    expect(context.description).toBe(
      "Something went wrong. Please try again. Contact support if the issue persists."
    );
    expect(context.timestamp).toBeDefined();
  });

  it("should handle string errors", () => {
    const error = "string error message";

    const context = getErrorContext(error);

    expect(context.technicalDetails).toBe("string error message");
    expect(context.stacktrace).toBe("");
    expect(context.description).toBe(
      "Something went wrong. Please try again. Contact support if the issue persists."
    );
    expect(context.timestamp).toBeDefined();
  });

  it("should handle Error instances with Tezos-specific errors", () => {
    const error = new Error("subtraction_underflow");

    const context = getErrorContext(error);

    expect(context.technicalDetails).toBe("subtraction_underflow");
    expect(context.description).toBe(
      "Insufficient balance, please make sure you have enough funds."
    );
    expect(context.stacktrace).toBeDefined();
    expect(context.timestamp).toBeDefined();
  });

  it("should handle CustomError instances", () => {
    const error = new CustomError("Custom error message");

    const context = getErrorContext(error);

    expect(context.technicalDetails).toBeUndefined();
    expect(context.description).toBe("Custom error message");
    expect(context.stacktrace).toBeDefined();
    expect(context.timestamp).toBeDefined();
  });

  it("should handle WalletConnectError instances", () => {
    const error = new WalletConnectError(
      "Custom WC error message",
      WcErrorCode.INTERNAL_ERROR,
      null
    );

    const context = getErrorContext(error);

    expect(context.technicalDetails).toBeUndefined();
    expect(context.description).toBe("Custom WC error message");
    expect(context.stacktrace).toBeDefined();
    expect(context.timestamp).toBeDefined();
    expect(context.code).toBe(WcErrorCode.INTERNAL_ERROR);
  });

  it("should handle HttpErrorResponse instances", () => {
    const error = {
      status: 503,
      message:
        "Http error response: (503) <html><head><title>503 Service Temporarily Unavailable</title></head>",
      url: "https://example.com/api",
    };

    const context = getErrorContext(error);
    expect(context.description).toBe(
      "HTTP request failed for https://example.com/api (503) Service Unavailable - The server is temporarily unable to handle the request. Please try again later or contact support."
    );
    expect(context.code).toBe(503);
    expect(context.technicalDetails).toEqual([
      503,
      "Service Unavailable - The server is temporarily unable to handle the request. Please try again later or contact support.",
      "https://example.com/api",
      "Http error response: (503) 503 Service Temporarily Unavailable",
    ]);
    expect(context.stacktrace).toBeDefined();
    expect(context.timestamp).toBeDefined();
  });

  it("should recognize well known http error codes", () => {
    expect(getHttpErrorMessage(123)).toEqual(
      "Unknown Error - Status code: 123. Please try again later or contact support."
    );
    for (const status of [400, 401, 403, 404, 405, 408, 409, 410, 500, 501, 502, 503, 504]) {
      expect(getHttpErrorMessage(status)).toBeDefined();
      expect(getHttpErrorMessage(status)).not.toEqual(
        "Unknown Error - Status code: 123. Please try again later or contact support."
      );
    }
  });
});

describe("getTezErrorMessage", () => {
  it("catches subtraction_underflow", () => {
    const res = getTezErrorMessage("subtraction_underflow");
    expect(res).toBe("Insufficient balance, please make sure you have enough funds.");
  });

  it("catches non_existing_contract", () => {
    const res = getTezErrorMessage("contract.non_existing_contract");
    expect(res).toBe("Contract does not exist, please check if the correct network is selected.");
  });

  it("catches staking_to_delegate_that_refuses_external_staking", () => {
    const res = getTezErrorMessage("staking_to_delegate_that_refuses_external_staking");
    expect(res).toBe("The baker you are trying to stake to does not accept external staking.");
  });

  it("catches empty_implicit_delegated_contract", () => {
    const res = getTezErrorMessage("empty_implicit_delegated_contract");
    expect(res).toBe(
      "Emptying an implicit delegated account is not allowed. End delegation before trying again."
    );
  });

  it("catches delegate.unchanged", () => {
    const res = getTezErrorMessage("delegate.unchanged");
    expect(res).toBe("The delegate is unchanged. Delegation to this address is already done.");
  });

  it("catches contract.manager.unregistered_delegate", () => {
    const res = getTezErrorMessage("contract.manager.unregistered_delegate");
    expect(res).toBe(
      "The provided delegate address is not registered as a delegate. Verify the delegate address and ensure it is active."
    );
  });

  it("returns undefined for unknown errors", () => {
    const err = "unknown error";
    expect(getTezErrorMessage(err)).toBeUndefined();
  });

  it("should return default error message for unknown error", () => {
    const error = new Error("Unknown error");
    const context = getErrorContext(error);
    expect(context.description).toBe(
      "Something went wrong. Please try again. Contact support if the issue persists."
    );
  });

  it("should return custom error message for CustomError", () => {
    const error = new CustomError("Custom error message");
    const context = getErrorContext(error);
    expect(context.description).toBe("Custom error message");
  });

  it("should return WalletConnectError message", () => {
    const error = new WalletConnectError("WC error custom text", WcErrorCode.INTERNAL_ERROR, null);
    const context = getErrorContext(error);
    expect(context.description).toBe("WC error custom text");
    expect(context.code).toBe(WcErrorCode.INTERNAL_ERROR);
    expect(context.technicalDetails).toBeUndefined();
  });

  it("should return TezosOperationError message", () => {
    const mockError: TezosOperationErrorWithMessage = {
      kind: "temporary",
      id: "proto.020-PsParisC.michelson_v1.script_rejected",
      with: { string: "Fail entrypoint" }, // Include the `with` field for testing
    };
    const error = new TezosOperationError(
      [mockError],
      "Operation failed due to a rejected script.",
      []
    );
    const context = getErrorContext(error);
    expect(context.description).toContain(
      "Rejected by chain. The contract code failed to run. Please check the contract.\nDetails: Fail entrypoint"
    );
    expect(context.technicalDetails).toEqual([
      "proto.020-PsParisC.michelson_v1.script_rejected",
      { with: { string: "Fail entrypoint" } },
    ]);
  });

  it("gives the plain sentence of a chain rejection and keeps the node's words as its detail", () => {
    const mockError: TezosOperationErrorWithMessage = {
      kind: "temporary",
      id: "proto.020-PsParisC.michelson_v1.script_rejected",
      with: { string: "Fail entrypoint" },
    };
    const context = getErrorContext(new TezosOperationError([mockError], "", []), true);

    expect(context.message).toBe("The contract code failed to run. Please check the contract.");
    expect(context.detail).toBe("proto.020-PsParisC.michelson_v1.script_rejected: Fail entrypoint");
  });

  it.each([
    // What the node says when an implicit account sends more tez than it has.
    "proto.024-PtTALLiN.contract.balance_too_low",
    "proto.024-PtTALLiN.tez.subtraction_underflow",
  ])("says that the account lacks tez for %s, not tokens", id => {
    const context = getErrorContext(
      new TezosOperationError([{ kind: "temporary", id }], "", []),
      true
    );

    expect(context.message).toBe(
      "This account doesn't have enough tez for this amount and the fees."
    );
    expect(context.message).not.toMatch(/token|proto\./);
    expect(context.detail).toContain(id);
  });

  it("finds the node's reason in the body of an HTTP error, and keeps the address out of the sentence", () => {
    const url = "https://rpc.tzbeta.net/chains/main/blocks/head/helpers/scripts/simulate_operation";
    const error = {
      status: 500,
      url,
      message: `Http error response: (500) [{"kind":"temporary","id":"proto.024-PtTALLiN.tez.subtraction_underflow","amounts":["1","2"]}]`,
    };

    const context = getErrorContext(error, true);

    expect(context.message).toBe(
      "This account doesn't have enough tez for this amount and the fees."
    );
    expect(context.message).not.toContain(url);
    expect(context.detail).toContain(`HTTP 500 from ${url}`);
    expect(context.detail).toContain("proto.024-PtTALLiN.tez.subtraction_underflow");
  });

  it.each([
    [503, "The network couldn't handle the request. Try again in a moment."],
    [429, "The network couldn't handle the request. Try again in a moment."],
    [404, "The network refused the request. Try again later."],
  ])("says in plain words that a request failed with %i", (status, message) => {
    const context = getErrorContext(
      { status, url: "https://api.tzkt.io/v1/operations", message: "Service Unavailable" },
      true
    );

    expect(context.message).toBe(message);
    expect(context.detail).toBe(
      `HTTP ${status} from https://api.tzkt.io/v1/operations: Service Unavailable`
    );
  });

  it("keeps a message the app wrote as it is, with no detail", () => {
    const context = getErrorContext(new CustomError("Custom error message"), true);

    expect(context.message).toBe("Custom error message");
    expect(context.detail).toBeUndefined();
  });

  it("should return error response for getWcErrorResponse", () => {
    const error = new Error("Unknown error");
    const response = getWcErrorResponse(error);
    expect(response.message).toBe(
      "Something went wrong. Please try again. Contact support if the issue persists."
    );
    expect(response.code).toBe(WcErrorCode.INTERNAL_ERROR);
    expect(response.data).toBe("Unknown error");
  });
});

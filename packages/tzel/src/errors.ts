export type TzelErrorCode =
  | "MAINNET_FORBIDDEN"
  | "WOTS_RESTORE_LOCKED"
  | "WOTS_EXHAUSTED"
  | "VALIDATION_ERROR"
  | "PROVER_ERROR"
  | "WASM_LOAD_ERROR";

export class TzelError extends Error {
  readonly code: TzelErrorCode;

  constructor(code: TzelErrorCode, message: string) {
    super(message);
    this.name = "TzelError";
    this.code = code;
  }
}

export class TzelMainnetForbiddenError extends TzelError {
  constructor(networkName: string) {
    super(
      "MAINNET_FORBIDDEN",
      `TzEL is restricted to Shadownet only and cannot run on "${networkName}".`
    );
    this.name = "TzelMainnetForbiddenError";
  }
}

export class TzelWotsRestoreLockError extends TzelError {
  constructor(address: string) {
    super(
      "WOTS_RESTORE_LOCKED",
      `Signing is locked for ${address} after backup restore until rollup state reconciliation completes.`
    );
    this.name = "TzelWotsRestoreLockError";
  }
}

export class TzelWotsExhaustedError extends TzelError {
  constructor(address: string, maxKeys: number) {
    super(
      "WOTS_EXHAUSTED",
      `All ${maxKeys} WOTS+ one-time signing keys for ${address} have been consumed. Rotate to a new diversified address.`
    );
    this.name = "TzelWotsExhaustedError";
  }
}

export class TzelValidationError extends TzelError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message);
    this.name = "TzelValidationError";
  }
}

export class TzelProverError extends TzelError {
  constructor(message: string) {
    super("PROVER_ERROR", message);
    this.name = "TzelProverError";
  }
}

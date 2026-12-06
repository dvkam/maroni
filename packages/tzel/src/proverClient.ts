import {
  DEFAULT_TZEL_DETECTION_URL,
  DEFAULT_TZEL_PROVER_URL,
  TZEL_ALLOWED_NETWORK,
  TZEL_DEFAULT_DAL_FEE_MUTEZ,
  TZEL_MAX_INPUT_NOTES,
  TZEL_MIN_PROTOCOL_FEE_MUTEZ,
} from "./constants";
import { TzelMainnetForbiddenError, TzelProverError, TzelValidationError } from "./errors";
import {
  type TzelEncryptedMemo,
  type TzelOperationKind,
  type TzelProverProgress,
  type TzelSpendAuthorizationPayload,
  type TzelWotsSignature,
} from "./types";

export const assertShadownetOnly = (networkName: string): void => {
  if (networkName.toLowerCase() !== TZEL_ALLOWED_NETWORK) {
    throw new TzelMainnetForbiddenError(networkName);
  }
};

export const validateEndpointUrl = (rawUrl: string, label: string): string => {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new TzelValidationError(`${label} must be a valid URL.`);
  }
  const isHttps = parsed.protocol === "https:";
  const isLocalHttp =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
  if (!isHttps && !isLocalHttp) {
    throw new TzelValidationError(`${label} must use HTTPS (or http://localhost for local dev).`);
  }
  if (parsed.search || parsed.hash) {
    throw new TzelValidationError(`${label} must not include query parameters or fragments.`);
  }
  return parsed.toString().replace(/\/$/, "");
};

export const validateOperationInput = (params: {
  network: string;
  kind: TzelOperationKind;
  amountMutez: bigint;
  protocolFeeMutez: bigint;
  dalFeeMutez: bigint;
  inputCommitmentsCount: number;
  recipient: string;
}): void => {
  assertShadownetOnly(params.network);
  if (params.amountMutez <= 0n) {
    throw new TzelValidationError("Amount must be greater than 0 mutez.");
  }
  if (params.protocolFeeMutez < TZEL_MIN_PROTOCOL_FEE_MUTEZ) {
    throw new TzelValidationError(
      `Protocol fee must be at least ${TZEL_MIN_PROTOCOL_FEE_MUTEZ.toString()} mutez (0.1 tez).`
    );
  }
  if (params.dalFeeMutez < 0n) {
    throw new TzelValidationError("DAL fee note amount cannot be negative.");
  }
  if (params.inputCommitmentsCount > TZEL_MAX_INPUT_NOTES) {
    throw new TzelValidationError(
      `TzEL transfers support at most ${TZEL_MAX_INPUT_NOTES} input notes (received ${params.inputCommitmentsCount}).`
    );
  }
  const recipient = params.recipient.trim();
  if (!recipient) {
    throw new TzelValidationError("Recipient address is required.");
  }
  if (params.kind === "unshield") {
    if (!/^(tz[1-4]|KT1)[1-9A-HJ-NP-Za-km-z]{33}$/.test(recipient)) {
      throw new TzelValidationError(
        "Unshield recipient must be a valid Tezos address (tz1, tz2, tz3, tz4, or KT1)."
      );
    }
  } else if (!/^tzel1[a-z0-9]{16,}$/i.test(recipient)) {
    throw new TzelValidationError(
      "Private transfer and shield recipients must be valid tzel1... addresses."
    );
  }
};

export type DelegatedProofRequest = {
  payload: TzelSpendAuthorizationPayload;
  wotsSignature: TzelWotsSignature | null;
};

export type DelegatedProofResult = {
  jobId: string;
  operationHash: string;
  dalSlotCommitment: string;
};

export type TzelProverClientOptions = {
  proverUrl?: string;
  detectionServiceUrl?: string;
  fetchImpl?: typeof fetch;
  /**
   * When true and the configured remote prover is unreachable (e.g. offline Shadownet UI preview),
   * falls back to a deterministic local Shadownet proof simulation. Defaults to false.
   */
  allowSimulatedFallback?: boolean;
};

const waitWithAbort = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolveWait, rejectWait) => {
    if (signal?.aborted) {
      rejectWait(new DOMException("Proof request cancelled", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolveWait();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      rejectWait(new DOMException("Proof request cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

export class TzelProverClient {
  private proverUrl: string;
  private detectionServiceUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly allowSimulatedFallback: boolean;

  constructor(options: TzelProverClientOptions = {}) {
    this.proverUrl = validateEndpointUrl(
      options.proverUrl ?? DEFAULT_TZEL_PROVER_URL,
      "Delegated prover URL"
    );
    this.detectionServiceUrl = validateEndpointUrl(
      options.detectionServiceUrl ?? DEFAULT_TZEL_DETECTION_URL,
      "Watch-only detection service URL"
    );
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.allowSimulatedFallback = options.allowSimulatedFallback ?? false;
  }

  getProverUrl(): string {
    return this.proverUrl;
  }

  getDetectionServiceUrl(): string {
    return this.detectionServiceUrl;
  }

  setEndpoints(proverUrl: string, detectionServiceUrl: string): void {
    this.proverUrl = validateEndpointUrl(proverUrl, "Delegated prover URL");
    this.detectionServiceUrl = validateEndpointUrl(
      detectionServiceUrl,
      "Watch-only detection service URL"
    );
  }

  async submitDelegatedProof(
    request: DelegatedProofRequest,
    onProgress?: (progress: TzelProverProgress) => void,
    signal?: AbortSignal
  ): Promise<DelegatedProofResult> {
    validateOperationInput({
      network: request.payload.network,
      kind: request.payload.kind,
      amountMutez: request.payload.amountMutez,
      protocolFeeMutez: request.payload.protocolFeeMutez,
      dalFeeMutez: request.payload.dalFeeMutez,
      inputCommitmentsCount: request.payload.inputCommitments.length,
      recipient: request.payload.recipient,
    });

    onProgress?.({
      stage: "submitting_job",
      percent: 25,
      kind: request.payload.kind,
      message: "Submitting WOTS+-bound payload to delegated STARK prover...",
    });

    const body = JSON.stringify({
      network: request.payload.network,
      kind: request.payload.kind,
      recipient: request.payload.recipient,
      amountMutez: request.payload.amountMutez.toString(),
      protocolFeeMutez: request.payload.protocolFeeMutez.toString(),
      dalFeeMutez: request.payload.dalFeeMutez.toString(),
      inputCommitments: request.payload.inputCommitments,
      nonce: request.payload.nonce,
      wotsSignature: request.wotsSignature,
    });

    try {
      const response = await this.fetchImpl(`${this.proverUrl}/v1/prove`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        ...(signal ? { signal } : {}),
      });

      if (!response.ok) {
        throw new TzelProverError(
          `Delegated prover returned HTTP ${response.status} for ${request.payload.kind}.`
        );
      }

      onProgress?.({
        stage: "proving_stark",
        percent: 65,
        kind: request.payload.kind,
        message: "Generating recursive Cairo/Stwo STARK proof (~300 KB)...",
      });

      const parsed = (await response.json()) as {
        jobId?: string;
        operationHash?: string;
        dalSlotCommitment?: string;
      };

      onProgress?.({
        stage: "posting_dal",
        percent: 88,
        kind: request.payload.kind,
        ...(parsed.jobId ? { jobId: parsed.jobId } : {}),
        message: "Posting proof and DAL fee note to Shadownet rollup...",
      });

      const jobId = parsed.jobId?.trim();
      const operationHash = parsed.operationHash?.trim();
      if (!operationHash) {
        throw new TzelProverError(
          `Delegated prover response for ${request.payload.kind} omitted operationHash.`
        );
      }
      const dalSlotCommitment = parsed.dalSlotCommitment?.trim() ?? "";

      return {
        jobId: jobId || `job-${request.payload.nonce.slice(0, 12)}`,
        operationHash,
        dalSlotCommitment,
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw error;
      }
      if (error instanceof TzelProverError || !this.allowSimulatedFallback) {
        if (error instanceof TzelProverError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : String(error);
        throw new TzelProverError(`Delegated prover request failed: ${message}`);
      }

      // Deterministic local Shadownet simulation when explicitly enabled.
      const jobId = `sim-${request.payload.nonce.slice(0, 12)}`;
      onProgress?.({
        stage: "proving_stark",
        percent: 60,
        kind: request.payload.kind,
        jobId,
        message: "Simulating delegated STARK proof on Shadownet...",
      });
      await waitWithAbort(120, signal);
      onProgress?.({
        stage: "posting_dal",
        percent: 88,
        kind: request.payload.kind,
        jobId,
        message: "Posting simulated proof + 0.1 tez fee note to Shadownet DAL...",
      });
      await waitWithAbort(80, signal);
      return {
        jobId,
        operationHash: `opTzelSim${request.payload.nonce.slice(0, 20)}`,
        dalSlotCommitment: `shSim${request.payload.nonce.slice(0, 16)}`,
      };
    }
  }

  async fetchDetectedNotes(
    viewingTag: string,
    networkName: string,
    signal?: AbortSignal
  ): Promise<TzelEncryptedMemo[]> {
    assertShadownetOnly(networkName);
    try {
      const response = await this.fetchImpl(
        `${this.detectionServiceUrl}/v1/detect?viewingTag=${encodeURIComponent(viewingTag)}`,
        { method: "GET", ...(signal ? { signal } : {}) }
      );
      if (!response.ok) {
        throw new TzelProverError(`Watch-only detection service returned HTTP ${response.status}.`);
      }
      const data = (await response.json()) as { memos?: TzelEncryptedMemo[] };
      return Array.isArray(data.memos) ? data.memos : [];
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw error;
      }
      if (this.allowSimulatedFallback) {
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new TzelProverError(`Detection service request failed: ${message}`);
    }
  }

  async fetchSpentLeafIndex(
    address: string,
    networkName: string,
    signal?: AbortSignal
  ): Promise<number> {
    assertShadownetOnly(networkName);
    try {
      const response = await this.fetchImpl(
        `${this.detectionServiceUrl}/v1/wots-state?address=${encodeURIComponent(address)}`,
        { method: "GET", ...(signal ? { signal } : {}) }
      );
      if (!response.ok) {
        throw new TzelProverError(`Rollup WOTS+ state query returned HTTP ${response.status}.`);
      }
      const data = (await response.json()) as { maxSpentLeafIndex?: number };
      return typeof data.maxSpentLeafIndex === "number" ? data.maxSpentLeafIndex : -1;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw error;
      }
      if (this.allowSimulatedFallback) {
        return -1;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new TzelProverError(`Failed to query rollup WOTS+ state: ${message}`);
    }
  }
}

export const calculateTotalFeeMutez = (
  protocolFeeMutez: bigint = TZEL_MIN_PROTOCOL_FEE_MUTEZ,
  dalFeeMutez: bigint = TZEL_DEFAULT_DAL_FEE_MUTEZ
): bigint => protocolFeeMutez + dalFeeMutez;

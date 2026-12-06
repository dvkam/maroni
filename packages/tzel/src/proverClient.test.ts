import { describe, expect, it, vi } from "vitest";

import {
  TZEL_ALLOWED_NETWORK,
  TZEL_DEFAULT_DAL_FEE_MUTEZ,
  TZEL_MAX_INPUT_NOTES,
  TZEL_MIN_PROTOCOL_FEE_MUTEZ,
} from "./constants";
import { TzelMainnetForbiddenError, TzelProverError, TzelValidationError } from "./errors";
import {
  TzelProverClient,
  assertShadownetOnly,
  calculateTotalFeeMutez,
  validateEndpointUrl,
  validateOperationInput,
} from "./proverClient";

describe("TzelProverClient & validation", () => {
  it("forbids Mainnet and any non-Shadownet network", () => {
    expect(() => assertShadownetOnly("shadownet")).not.toThrow();
    expect(() => assertShadownetOnly("mainnet")).toThrow(TzelMainnetForbiddenError);
    expect(() => assertShadownetOnly("ghostnet")).toThrow(TzelMainnetForbiddenError);
  });

  it("validates endpoint URLs to HTTPS or localhost HTTP", () => {
    expect(validateEndpointUrl("https://prover.example.com/", "Prover")).toBe(
      "https://prover.example.com"
    );
    expect(validateEndpointUrl("http://localhost:8080/", "Prover")).toBe("http://localhost:8080");
    expect(() => validateEndpointUrl("http://evil.example.com", "Prover")).toThrow(
      TzelValidationError
    );
    expect(() => validateEndpointUrl("not-a-url", "Prover")).toThrow(TzelValidationError);
  });

  it("enforces protocol fee >= 0.1 tez and <= 7 input notes", () => {
    expect(() =>
      validateOperationInput({
        network: TZEL_ALLOWED_NETWORK,
        kind: "transfer",
        amountMutez: 1_000_000n,
        protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ - 1n,
        dalFeeMutez: TZEL_DEFAULT_DAL_FEE_MUTEZ,
        inputCommitmentsCount: 1,
        recipient: "tzel1recipient0000000000000000000000000000",
      })
    ).toThrow(TzelValidationError);

    expect(() =>
      validateOperationInput({
        network: TZEL_ALLOWED_NETWORK,
        kind: "transfer",
        amountMutez: 1_000_000n,
        protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
        dalFeeMutez: TZEL_DEFAULT_DAL_FEE_MUTEZ,
        inputCommitmentsCount: TZEL_MAX_INPUT_NOTES + 1,
        recipient: "tzel1recipient0000000000000000000000000000",
      })
    ).toThrow(TzelValidationError);

    expect(calculateTotalFeeMutez()).toBe(110_000n);
  });

  it("submits delegated proof jobs and reports progress stages", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          jobId: "job-42",
          operationHash: "opHash42",
          dalSlotCommitment: "sh42",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const client = new TzelProverClient({ fetchImpl: fetchMock });
    const stages: string[] = [];

    const result = await client.submitDelegatedProof(
      {
        payload: {
          kind: "shield",
          network: TZEL_ALLOWED_NETWORK,
          recipient: "tzel1recipient0000000000000000000000000000",
          amountMutez: 2_000_000n,
          protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
          dalFeeMutez: TZEL_DEFAULT_DAL_FEE_MUTEZ,
          inputCommitments: [],
          nonce: "1234567890abcdef",
        },
        wotsSignature: null,
      },
      progress => stages.push(progress.stage)
    );

    expect(result.jobId).toBe("job-42");
    expect(result.operationHash).toBe("opHash42");
    expect(stages).toEqual(["submitting_job", "proving_stark", "posting_dal"]);
  });

  it("throws TzelProverError on HTTP error when fallback is disabled", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("boom", { status: 503 }));
    const client = new TzelProverClient({ fetchImpl: fetchMock });

    await expect(
      client.submitDelegatedProof({
        payload: {
          kind: "shield",
          network: TZEL_ALLOWED_NETWORK,
          recipient: "tzel1recipient0000000000000000000000000000",
          amountMutez: 1_000_000n,
          protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
          dalFeeMutez: TZEL_DEFAULT_DAL_FEE_MUTEZ,
          inputCommitments: [],
          nonce: "abcdef1234567890",
        },
        wotsSignature: null,
      })
    ).rejects.toThrow(TzelProverError);
  });

  it("queries watch-only detection service and rollup spent leaf index", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            memos: [
              {
                commitment: "cm_1",
                ciphertextHex: "abcd",
                viewingTag: "tag1",
                amountMutezHint: "500000",
                diversificationIndex: 0,
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ maxSpentLeafIndex: 7 }), { status: 200 })
      );

    const client = new TzelProverClient({ fetchImpl: fetchMock });
    client.setEndpoints("https://prover2.example.com/", "https://detect2.example.com/");
    expect(client.getProverUrl()).toBe("https://prover2.example.com");
    expect(client.getDetectionServiceUrl()).toBe("https://detect2.example.com");

    const memos = await client.fetchDetectedNotes("tag1", TZEL_ALLOWED_NETWORK);
    expect(memos).toHaveLength(1);
    const maxSpent = await client.fetchSpentLeafIndex(
      "tzel1recipient0000000000000000000000000000",
      TZEL_ALLOWED_NETWORK
    );
    expect(maxSpent).toBe(7);
  });

  it("rejects invalid amount, negative DAL fee, and empty recipient", () => {
    expect(() =>
      validateOperationInput({
        network: TZEL_ALLOWED_NETWORK,
        kind: "shield",
        amountMutez: 0n,
        protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
        dalFeeMutez: 0n,
        inputCommitmentsCount: 0,
        recipient: "tzel1recipient0000000000000000000000000000",
      })
    ).toThrow(TzelValidationError);

    expect(() =>
      validateOperationInput({
        network: TZEL_ALLOWED_NETWORK,
        kind: "shield",
        amountMutez: 100n,
        protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
        dalFeeMutez: -1n,
        inputCommitmentsCount: 0,
        recipient: "tzel1recipient0000000000000000000000000000",
      })
    ).toThrow(TzelValidationError);

    expect(() =>
      validateOperationInput({
        network: TZEL_ALLOWED_NETWORK,
        kind: "shield",
        amountMutez: 100n,
        protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
        dalFeeMutez: 0n,
        inputCommitmentsCount: 0,
        recipient: "   ",
      })
    ).toThrow(TzelValidationError);
  });
});

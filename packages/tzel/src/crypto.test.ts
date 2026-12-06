import { describe, expect, it } from "vitest";

import {
  TZEL_ALLOWED_NETWORK,
  TZEL_DEFAULT_DAL_FEE_MUTEZ,
  TZEL_MIN_PROTOCOL_FEE_MUTEZ,
} from "./constants";
import { createSimulatedShadownetBackend, loadTzelWasmBackend } from "./crypto";
import { TzelError, TzelValidationError } from "./errors";

describe("TzelCryptoBackend", () => {
  it("derives deterministic unlinkable diversified addresses and binds WOTS+ payloads", async () => {
    const backend = createSimulatedShadownetBackend();
    expect(backend.mode).toBe("simulated-shadownet");
    const seed = new Uint8Array(32).fill(7);

    const addr0 = await backend.deriveDiversifiedAddress(seed, 0);
    const addr1 = await backend.deriveDiversifiedAddress(seed, 1);

    expect(addr0.address).toMatch(/^tzel1[0-9a-f]{38}$/);
    expect(addr1.address).toMatch(/^tzel1[0-9a-f]{38}$/);
    expect(addr0.address).not.toBe(addr1.address);
    expect(addr0.viewingTag).not.toBe(addr1.viewingTag);

    const basePayload = {
      kind: "transfer" as const,
      network: TZEL_ALLOWED_NETWORK,
      recipient: addr1.address,
      amountMutez: 500_000n,
      protocolFeeMutez: TZEL_MIN_PROTOCOL_FEE_MUTEZ,
      dalFeeMutez: TZEL_DEFAULT_DAL_FEE_MUTEZ,
      inputCommitments: ["cm_1"],
      nonce: "abc123",
    };

    const sigA = await backend.signSpendAuthorization(seed, addr0, 0, basePayload);
    const sigB = await backend.signSpendAuthorization(seed, addr0, 0, {
      ...basePayload,
      recipient: "tzel1attacker000000000000000000000000000000",
    });

    expect(sigA.payloadHashHex).not.toBe(sigB.payloadHashHex);
    expect(sigA.signatureHex).not.toBe(sigB.signatureHex);
  });

  it("rejects negative diversification index", async () => {
    const backend = createSimulatedShadownetBackend();
    const seed = await backend.generateMasterSeed();
    await expect(backend.deriveDiversifiedAddress(seed, -1)).rejects.toThrow(TzelValidationError);
  });

  it("decrypts matching viewing-tag memos and ignores non-matching ones", async () => {
    const backend = createSimulatedShadownetBackend();
    const seed = new Uint8Array(32).fill(9);
    const addr0 = await backend.deriveDiversifiedAddress(seed, 0);

    const matched = await backend.decryptMemo(seed, {
      commitment: "cm_match",
      ciphertextHex: "deadbeef",
      viewingTag: addr0.viewingTag,
      amountMutezHint: "1500000",
      diversificationIndex: 0,
    });
    expect(matched).not.toBeNull();
    expect(matched?.amountMutez).toBe(1_500_000n);

    const unmatched = await backend.decryptMemo(seed, {
      commitment: "cm_other",
      ciphertextHex: "deadbeef",
      viewingTag: "0000000000000000",
      amountMutezHint: "1500000",
      diversificationIndex: 0,
    });
    expect(unmatched).toBeNull();
  });

  it("wraps WASM loading failures in TzelError(WASM_LOAD_ERROR)", async () => {
    const mockFetch = () => Promise.resolve(new Response("not found", { status: 404 }));
    await expect(loadTzelWasmBackend("https://example.com/tzel.wasm", mockFetch)).rejects.toThrow(
      TzelError
    );
  });
});

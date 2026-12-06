import { describe, expect, it } from "vitest";

import {
  TZEL_ALLOWED_NETWORK,
  TZEL_DEFAULT_DAL_FEE_MUTEZ,
  TZEL_MIN_PROTOCOL_FEE_MUTEZ,
} from "./constants";
import {
  createSimulatedMemoCiphertext,
  createSimulatedShadownetBackend,
  decryptTzelSeed,
  encryptTzelSeed,
  loadTzelWasmBackend,
} from "./crypto";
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

  it("decrypts authenticated viewing-tag memos and rejects forged or non-matching ones", async () => {
    const backend = createSimulatedShadownetBackend();
    const seed = new Uint8Array(32).fill(9);
    const addr0 = await backend.deriveDiversifiedAddress(seed, 0);

    const ciphertextHex = await createSimulatedMemoCiphertext(
      seed,
      0,
      "cm_match",
      1_500_000n,
      addr0.viewingTag
    );

    const matched = await backend.decryptMemo(seed, {
      commitment: "cm_match",
      ciphertextHex,
      viewingTag: addr0.viewingTag,
      diversificationIndex: 0,
    });
    expect(matched).not.toBeNull();
    expect(matched?.amountMutez).toBe(1_500_000n);

    // Forged / unauthenticated hint-only memo must be rejected
    const forged = await backend.decryptMemo(seed, {
      commitment: "cm_forged",
      ciphertextHex: "deadbeef",
      viewingTag: addr0.viewingTag,
      amountMutezHint: "999999999",
      diversificationIndex: 0,
    });
    expect(forged).toBeNull();

    const unmatched = await backend.decryptMemo(seed, {
      commitment: "cm_other",
      ciphertextHex,
      viewingTag: "0000000000000000",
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

  it("encrypts and decrypts a 32-byte vault seed with PBKDF2 + AES-GCM and rejects wrong passphrases", async () => {
    const seed = new Uint8Array(32).fill(42);
    const encrypted = await encryptTzelSeed(seed, "correct-horse-battery", 10_000);
    expect(encrypted.version).toBe(1);
    expect(encrypted.kdf).toBe("pbkdf2-sha256");

    const decrypted = await decryptTzelSeed(encrypted, "correct-horse-battery");
    expect(Array.from(decrypted)).toEqual(Array.from(seed));

    await expect(decryptTzelSeed(encrypted, "wrong-passphrase")).rejects.toThrow(
      TzelValidationError
    );
    await expect(encryptTzelSeed(seed, "short", 10_000)).rejects.toThrow(TzelValidationError);
  });
});

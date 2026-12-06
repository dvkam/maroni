import { TzelError, TzelValidationError } from "./errors";
import {
  type TzelCryptoMode,
  type TzelDiversifiedAddress,
  type TzelEncryptedMemo,
  type TzelNote,
  type TzelSpendAuthorizationPayload,
  type TzelWotsSignature,
} from "./types";

export interface TzelCryptoBackend {
  readonly mode: TzelCryptoMode;
  generateMasterSeed(): Promise<Uint8Array>;
  deriveDiversifiedAddress(
    masterSeed: Uint8Array,
    diversificationIndex: number
  ): Promise<TzelDiversifiedAddress>;
  signSpendAuthorization(
    masterSeed: Uint8Array,
    address: TzelDiversifiedAddress,
    leafIndex: number,
    payload: TzelSpendAuthorizationPayload
  ): Promise<TzelWotsSignature>;
  decryptMemo(masterSeed: Uint8Array, memo: TzelEncryptedMemo): Promise<TzelNote | null>;
}

const textEncoder = new TextEncoder();

export const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

export const hexToBytes = (hex: string): Uint8Array | null => {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
};

export type TzelEncryptedSeed = {
  version: 1;
  kdf: "pbkdf2-sha256";
  iterations: number;
  saltHex: string;
  ivHex: string;
  ciphertextHex: string;
};

export const TZEL_SEED_PBKDF2_ITERATIONS = 600_000;
export const TZEL_MIN_PASSPHRASE_LENGTH = 8;

const deriveAesKeyFromPassphrase = async (
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> => {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    textEncoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as Uint8Array<ArrayBuffer>,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
};

export const encryptTzelSeed = async (
  seed: Uint8Array,
  passphrase: string,
  iterations: number = TZEL_SEED_PBKDF2_ITERATIONS
): Promise<TzelEncryptedSeed> => {
  if (seed.length !== 32) {
    throw new TzelValidationError("TzEL master seed must be 32 bytes.");
  }
  if (passphrase.length < TZEL_MIN_PASSPHRASE_LENGTH) {
    throw new TzelValidationError(
      `Vault passphrase must be at least ${TZEL_MIN_PASSPHRASE_LENGTH} characters.`
    );
  }
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const aesKey = await deriveAesKeyFromPassphrase(passphrase, salt, iterations);
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as Uint8Array<ArrayBuffer> },
    aesKey,
    seed as Uint8Array<ArrayBuffer>
  );

  return {
    version: 1,
    kdf: "pbkdf2-sha256",
    iterations,
    saltHex: bytesToHex(salt),
    ivHex: bytesToHex(iv),
    ciphertextHex: bytesToHex(new Uint8Array(encrypted)),
  };
};

export const decryptTzelSeed = async (
  encrypted: TzelEncryptedSeed,
  passphrase: string
): Promise<Uint8Array> => {
  const salt = hexToBytes(encrypted.saltHex);
  const iv = hexToBytes(encrypted.ivHex);
  const ciphertext = hexToBytes(encrypted.ciphertextHex);
  if (
    !salt ||
    salt.length !== 16 ||
    !iv ||
    iv.length !== 12 ||
    !ciphertext ||
    !passphrase ||
    encrypted.iterations < 1
  ) {
    throw new TzelValidationError("Invalid encrypted TzEL vault seed.");
  }

  try {
    const aesKey = await deriveAesKeyFromPassphrase(passphrase, salt, encrypted.iterations);
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as Uint8Array<ArrayBuffer> },
      aesKey,
      ciphertext as Uint8Array<ArrayBuffer>
    );
    const seed = new Uint8Array(decrypted);
    if (seed.length !== 32) {
      throw new TzelValidationError("Decrypted TzEL seed has unexpected length.");
    }
    return seed;
  } catch (error) {
    if (error instanceof TzelValidationError) {
      throw error;
    }
    throw new TzelValidationError("Incorrect vault passphrase or corrupted encrypted seed.");
  }
};

const sha256Hex = async (...parts: (Uint8Array | string)[]): Promise<string> => {
  const chunks = parts.map(part => (typeof part === "string" ? textEncoder.encode(part) : part));
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", combined);
  return bytesToHex(new Uint8Array(digest));
};

export const serializeSpendPayload = (payload: TzelSpendAuthorizationPayload): string =>
  JSON.stringify({
    kind: payload.kind,
    network: payload.network,
    recipient: payload.recipient,
    amountMutez: payload.amountMutez.toString(),
    protocolFeeMutez: payload.protocolFeeMutez.toString(),
    dalFeeMutez: payload.dalFeeMutez.toString(),
    inputCommitments: [...payload.inputCommitments],
    nonce: payload.nonce,
  });

export const createSimulatedMemoCiphertext = async (
  masterSeed: Uint8Array,
  diversificationIndex: number,
  commitment: string,
  amountMutez: bigint,
  viewingTag: string
): Promise<string> => {
  const mac = await sha256Hex(
    "tzel:shadownet:memo-mac:v1",
    masterSeed,
    `:${diversificationIndex}:${commitment}:${amountMutez.toString()}:${viewingTag}`
  );
  return `v1:${amountMutez.toString()}:${mac}`;
};

/**
 * Pure WebCrypto SHA-256 Shadownet experimental backend.
 * Uses zero elliptic curves and mirrors the Rust `tzel-wallet` WASM contract
 * (keygen, diversified addresses, WOTS+ output-binding signatures, ML-KEM viewing tag scan)
 * until a compiled `tzel-wallet.wasm` binary is supplied via `loadTzelWasmBackend`.
 */
export const createSimulatedShadownetBackend = (): TzelCryptoBackend => ({
  mode: "simulated-shadownet",

  generateMasterSeed(): Promise<Uint8Array> {
    const seed = new Uint8Array(32);
    globalThis.crypto.getRandomValues(seed);
    return Promise.resolve(seed);
  },

  async deriveDiversifiedAddress(
    masterSeed: Uint8Array,
    diversificationIndex: number
  ): Promise<TzelDiversifiedAddress> {
    if (!Number.isInteger(diversificationIndex) || diversificationIndex < 0) {
      throw new TzelValidationError(
        `diversificationIndex must be a non-negative integer, received ${diversificationIndex}.`
      );
    }
    const addrDigest = await sha256Hex(
      "tzel:shadownet:addr:v1",
      masterSeed,
      `:${diversificationIndex}`
    );
    const tagDigest = await sha256Hex(
      "tzel:shadownet:fmd:v1",
      masterSeed,
      `:${diversificationIndex}`
    );
    return {
      address: `tzel1${addrDigest.slice(0, 38)}`,
      diversificationIndex,
      viewingTag: tagDigest.slice(0, 16),
    };
  },

  async signSpendAuthorization(
    masterSeed: Uint8Array,
    address: TzelDiversifiedAddress,
    leafIndex: number,
    payload: TzelSpendAuthorizationPayload
  ): Promise<TzelWotsSignature> {
    const serialized = serializeSpendPayload(payload);
    const payloadHashHex = await sha256Hex("tzel:shadownet:payload:v1", serialized);
    const leafSecret = await sha256Hex(
      "tzel:shadownet:wots-leaf:v1",
      masterSeed,
      `:${address.diversificationIndex}:${leafIndex}`
    );
    const signatureHex = await sha256Hex("tzel:shadownet:wots-sig:v1", leafSecret, payloadHashHex);
    return {
      leafIndex,
      address: address.address,
      payloadHashHex,
      signatureHex,
      mode: "simulated-shadownet",
    };
  },

  async decryptMemo(masterSeed: Uint8Array, memo: TzelEncryptedMemo): Promise<TzelNote | null> {
    if (!memo.commitment.trim() || !memo.ciphertextHex.trim()) {
      return null;
    }
    const divIndex = memo.diversificationIndex ?? 0;
    if (!Number.isInteger(divIndex) || divIndex < 0) {
      return null;
    }
    const expected = await this.deriveDiversifiedAddress(masterSeed, divIndex);
    if (memo.viewingTag !== expected.viewingTag) {
      return null;
    }
    const parts = memo.ciphertextHex.split(":");
    if (parts.length !== 3 || parts[0] !== "v1" || !/^\d+$/.test(parts[1]!)) {
      return null;
    }
    const amountMutez = BigInt(parts[1]!);
    if (amountMutez <= 0n) {
      return null;
    }
    const expectedMac = await sha256Hex(
      "tzel:shadownet:memo-mac:v1",
      masterSeed,
      `:${divIndex}:${memo.commitment}:${amountMutez.toString()}:${expected.viewingTag}`
    );
    if (parts[2] !== expectedMac) {
      return null;
    }
    const nullifier = await sha256Hex(
      "tzel:shadownet:nullifier:v1",
      masterSeed,
      `:${memo.commitment}`
    );
    return {
      commitment: memo.commitment,
      nullifier,
      amountMutez,
      diversificationIndex: divIndex,
      spent: false,
      createdAt: Date.now(),
    };
  },
});

export type TzelWasmExports = {
  derive_diversified_address: (seedHex: string, index: number) => string;
  sign_wots_payload: (
    seedHex: string,
    index: number,
    leafIndex: number,
    payloadJson: string
  ) => string;
  decrypt_memo_json: (seedHex: string, memoJson: string) => string | null;
};

/**
 * Lazy loader for a compiled Rust `tzel-wallet` WebAssembly module (excluding the 13 GB STARK prover).
 * Validates required exports before exposing the `wasm` backend.
 */
export const loadTzelWasmBackend = async (
  wasmUrl: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<TzelCryptoBackend> => {
  try {
    const response = await fetchImpl(wasmUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${wasmUrl}`);
    }
    const bytes = await response.arrayBuffer();
    const instantiated = await WebAssembly.instantiate(bytes, {});
    const exports = instantiated.instance.exports as Partial<TzelWasmExports>;
    if (
      typeof exports.derive_diversified_address !== "function" ||
      typeof exports.sign_wots_payload !== "function" ||
      typeof exports.decrypt_memo_json !== "function"
    ) {
      throw new Error("WASM module is missing required tzel-wallet exports.");
    }

    const wasmExports = exports as TzelWasmExports;
    return {
      mode: "wasm",
      generateMasterSeed(): Promise<Uint8Array> {
        const seed = new Uint8Array(32);
        globalThis.crypto.getRandomValues(seed);
        return Promise.resolve(seed);
      },
      deriveDiversifiedAddress(masterSeed, diversificationIndex) {
        const raw = wasmExports.derive_diversified_address(
          bytesToHex(masterSeed),
          diversificationIndex
        );
        const parsed = JSON.parse(raw) as { address: string; viewingTag: string };
        return Promise.resolve({
          address: parsed.address,
          diversificationIndex,
          viewingTag: parsed.viewingTag,
        });
      },
      async signSpendAuthorization(masterSeed, address, leafIndex, payload) {
        const serialized = serializeSpendPayload(payload);
        const payloadHashHex = await sha256Hex("tzel:shadownet:payload:v1", serialized);
        const signatureHex = wasmExports.sign_wots_payload(
          bytesToHex(masterSeed),
          address.diversificationIndex,
          leafIndex,
          serialized
        );
        return {
          leafIndex,
          address: address.address,
          payloadHashHex,
          signatureHex,
          mode: "wasm",
        };
      },
      decryptMemo(masterSeed, memo) {
        const raw = wasmExports.decrypt_memo_json(bytesToHex(masterSeed), JSON.stringify(memo));
        if (!raw) {
          return Promise.resolve(null);
        }
        const parsed = JSON.parse(raw) as {
          commitment: string;
          nullifier: string;
          amountMutez: string;
          diversificationIndex: number;
        };
        return Promise.resolve({
          commitment: parsed.commitment,
          nullifier: parsed.nullifier,
          amountMutez: BigInt(parsed.amountMutez),
          diversificationIndex: parsed.diversificationIndex,
          spent: false,
          createdAt: Date.now(),
        });
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TzelError("WASM_LOAD_ERROR", `Failed to load tzel-wallet WASM module: ${message}`);
  }
};

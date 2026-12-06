import readmeText from "../../../README.md" with { type: "text" };
import sampleBytes from "../../../apps/web/src/assets/icons/tez.svg" with { type: "bytes" };

export function encodeHex(bytes: Uint8Array): string {
  return bytes.toHex();
}

export function decodeHex(hex: string): Uint8Array {
  return Uint8Array.fromHex(hex);
}

export function serializeRawMutez(mutez: string): string {
  return JSON.stringify({ amount: JSON.rawJSON(mutez) });
}

export function getCachedBalance(cache: Map<string, bigint>, pkh: string): bigint {
  return cache.getOrInsertComputed(pkh, () => 0n);
}

export const importedMetadata = {
  readmeLength: readmeText.length,
  sampleByteLength: sampleBytes.byteLength,
};

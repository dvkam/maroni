const MUTEZ_PER_TEZ = 1_000_000n;

export const formatMutezAsTez = (mutez: bigint): string => {
  const whole = mutez / MUTEZ_PER_TEZ;
  const fraction = (mutez % MUTEZ_PER_TEZ).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole.toString()}.${fraction} XTZ` : `${whole.toString()} XTZ`;
};

export const parseTezToMutez = (raw: string): bigint | null => {
  const trimmed = raw.trim();
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(trimmed)) {
    return null;
  }
  const [wholePart = "0", fracPart = ""] = trimmed.split(".");
  return BigInt(wholePart) * MUTEZ_PER_TEZ + BigInt(fracPart.padEnd(6, "0"));
};

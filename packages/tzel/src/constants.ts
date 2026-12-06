export const TZEL_ALLOWED_NETWORK = "shadownet" as const;

export const TZEL_MIN_PROTOCOL_FEE_MUTEZ = 100_000n;
export const TZEL_DEFAULT_DAL_FEE_MUTEZ = 10_000n;

export const TZEL_WOTS_MAX_KEYS = 65_536;
export const TZEL_WOTS_ROTATION_THRESHOLD = 0.8;
export const TZEL_WOTS_ROTATION_KEY_COUNT = Math.floor(
  TZEL_WOTS_MAX_KEYS * TZEL_WOTS_ROTATION_THRESHOLD
);

export const TZEL_MAX_INPUT_NOTES = 7;
export const TZEL_MAX_OUTPUT_NOTES = 3;

export const DEFAULT_TZEL_PROVER_URL = "https://prover.tzel.shadownet.teztnets.com";
export const DEFAULT_TZEL_DETECTION_URL = "https://detect.tzel.shadownet.teztnets.com";

export const TZEL_TESTNET_DISCLAIMER =
  "Experimental R&D (Shadownet Only). Keys are testnet-only and unaudited — never use for real value.";

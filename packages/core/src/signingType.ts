import { SigningType } from "@maroni/utils";

// Kept apart from ./decodeBeaconPayload, which needs Taquito's local-forging and michel-codec: request
// handlers only need this to pick the signing type and should not load those.
export const getSigningTypeFromPayload = (payload: string): SigningType =>
  payload.startsWith("05")
    ? SigningType.MICHELINE
    : payload.startsWith("03")
      ? SigningType.OPERATION
      : SigningType.RAW;

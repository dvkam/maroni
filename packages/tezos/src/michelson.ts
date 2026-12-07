import { Parser } from "@taquito/michel-codec";

export const isValidMichelson = (object: unknown): boolean => {
  if (typeof object !== "object" || object === null) {
    return false;
  }
  try {
    new Parser().parseJSON(object);

    return true;
  } catch {
    return false;
  }
};

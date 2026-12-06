import { Parser } from "@taquito/michel-codec";

export const isValidMichelson = (object: unknown): boolean => {
  try {
    new Parser().parseJSON(object as object);

    return true;
  } catch {
    return false;
  }
};

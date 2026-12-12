import { CODEC, ProtocolsHash, Uint8ArrayConsumer, getCodec } from "@taquito/local-forging";
import { DefaultProtocol, type MichelsonData, unpackData } from "@taquito/michel-codec";

import { SigningType } from "@maroni/utils";

import { escapeHiddenCharacters, inspectPayloadText } from "./payloadText";

const NOT_DECODED = "The payload is not readable text and could not be decoded.";

/**
 * Decodes a sign request payload for display.
 *
 * Readable text, in any language, is shown as text: the same bytes the check run before signing
 * calls a readable message (see payloadText). Packed Micheline data and a forged operation are
 * shown decoded as JSON. Anything else, text with hidden formatting and every payload signed as
 * an operation come back unchanged with `error` set, so that the dialog shows the hexadecimal and
 * says why.
 *
 * @param payload - The payload to decode.
 * @returns The text to show, or the original payload and `error` if it is not readable.
 * @see {@link https://taquito.io/docs/signing/} for more info.
 */
export const decodeBeaconPayload = (
  payload: string,
  signingType: SigningType
): { result: string; error?: string } => {
  if (!payload.length) {
    return { result: "" };
  }
  const hex = payload.startsWith("0x") ? payload.slice(2) : payload;
  const notDecoded = { result: payload, error: NOT_DECODED };

  // 03 marks the bytes as an operation. Shown as text, they could pass for a harmless message.
  if (signingType === SigningType.OPERATION || hex.startsWith("03")) {
    return notDecoded;
  }

  const inspected = inspectPayloadText(hex);
  if (inspected !== undefined) {
    // Text with hidden formatting would look other than it is signed: no decoding of it is shown.
    return inspected.hasHiddenFormatting ? notDecoded : { result: inspected.text };
  }

  if (hex.startsWith("05")) {
    const data = unpack(hex);
    // A lone string that is not readable text stays in hexadecimal.
    if (data !== undefined && !("string" in data && Object.keys(data).length === 1)) {
      return { result: escapeHiddenCharacters(JSON.stringify(data)) };
    }
  }

  if (signingType === SigningType.RAW) {
    const operation = decodeOperation(hex);
    if (operation !== undefined) {
      return { result: escapeHiddenCharacters(JSON.stringify(operation)) };
    }
  }

  return notDecoded;
};

const unpack = (hex: string): MichelsonData | undefined => {
  try {
    const consumer = Uint8ArrayConsumer.fromHexString(hex);
    return unpackData(consumer.consume(consumer.length()));
  } catch {
    return undefined;
  }
};

const defaultProtocolHash = Object.values(ProtocolsHash).find(
  proto => (proto as string) === (DefaultProtocol as string)
);

const decodeOperation = (hex: string): unknown => {
  if (defaultProtocolHash === undefined) {
    return undefined;
  }
  try {
    return getCodec(CODEC.MANAGER, defaultProtocolHash).decoder(hex);
  } catch {
    return undefined;
  }
};

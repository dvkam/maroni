// What counts as readable text in a payload to sign. The check run before signing and the
// dialog that shows the payload both use it, so a payload the check calls a readable message is
// also shown as text.

const HEX = /^(?:[0-9a-f]{2})*$/i;

export const isHex = (hex: string): boolean => HEX.test(hex);

const hexToBytes = (hex: string): Uint8Array => {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
};

// Tab, line feed and carriage return are part of ordinary text; other control characters are
// a sign that the bytes are not a message meant to be read.
const isReadable = (text: string): boolean => {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code !== 9 && code !== 10 && code !== 13 && (code < 32 || code === 127)) {
      return false;
    }
  }
  return true;
};

/** The text the bytes spell, if they are valid UTF-8 and readable. Any language, not only ASCII. */
export const readText = (hex: string): string | undefined => {
  if (!isHex(hex)) {
    return undefined;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(hexToBytes(hex));
    return isReadable(text) ? text : undefined;
  } catch {
    return undefined;
  }
};

// A packed Micheline string: 05 (packed data), 01 (string), a four-byte length, the text.
const PACKED_STRING_HEADER_LENGTH = 12;

/** The text of a packed Micheline string, if its bytes are readable text. */
export const readPackedString = (hex: string): string | undefined => {
  if (!hex.startsWith("0501") || hex.length < PACKED_STRING_HEADER_LENGTH) {
    return undefined;
  }
  const length = parseInt(hex.slice(4, PACKED_STRING_HEADER_LENGTH), 16);
  const body = hex.slice(PACKED_STRING_HEADER_LENGTH);
  return body.length === length * 2 ? readText(body) : undefined;
};

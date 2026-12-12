// What counts as readable text in a payload to sign. The check run before signing and the
// dialog that shows the payload both use it, so a payload the check calls a readable message is
// also shown as text, and one that cannot be shown as it is signed is shown as hexadecimal.

const HEX = /^(?:[0-9a-f]{2})*$/i;

export const isHex = (hex: string): boolean => HEX.test(hex);

const hexToBytes = (hex: string): Uint8Array => {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
};

// Control characters are a sign that the bytes are not a message meant to be read: C0 and DEL,
// and C1 (U+0080 to U+009F), which UTF-8 can encode as well. Tab, line feed and carriage return
// are part of ordinary text.
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;

// Characters that make text look other than it is signed, and that no honest message needs:
// - the bidirectional embeddings, overrides and isolates (U+202A to U+202E, U+2066 to U+2069):
//   they reorder what is shown, so that "moc.elpmaxe" can read as "example.com";
// - characters that show nothing and can hide or split a word: the soft hyphen (U+00AD), the
//   zero width space (U+200B), the word joiner (U+2060), U+FEFF inside the text (a leading byte
//   order mark is dropped when the bytes are decoded), and the tag characters (U+E0000 to
//   U+E007F), which can carry a whole hidden text. Tags also spell the flags of England,
//   Scotland and Wales; a message with one of those is shown as hexadecimal.
// Allowed, because real text needs them: the zero width non-joiner and joiner (U+200C, U+200D)
// in Persian, Indic scripts and emoji sequences, and the left-to-right, right-to-left and Arabic
// letter marks (U+200E, U+200F, U+061C) in right-to-left text. Those marks place neutral
// characters such as punctuation and digits; they cannot reorder letters.
const HIDDEN_FORMATTING =
  /[\u00AD\u200B\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;

/**
 * What the bytes spell, if they are valid UTF-8 without control characters: the text, and
 * whether it holds hidden formatting that would make it look other than it is signed. Any
 * language, not only ASCII.
 */
export type InspectedText = { readonly text: string; readonly hasHiddenFormatting: boolean };

export const inspectText = (hex: string): InspectedText | undefined => {
  if (!isHex(hex)) {
    return undefined;
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(hexToBytes(hex));
  } catch {
    return undefined;
  }
  return CONTROL.test(text)
    ? undefined
    : { text, hasHiddenFormatting: HIDDEN_FORMATTING.test(text) };
};

// A packed Micheline string: 05 (packed data), 01 (string), a four-byte length, the text.
const PACKED_STRING_HEADER_LENGTH = 12;

/** The text of a packed Micheline string, inspected as `inspectText` does. */
export const inspectPackedString = (hex: string): InspectedText | undefined => {
  if (!hex.startsWith("0501") || hex.length < PACKED_STRING_HEADER_LENGTH) {
    return undefined;
  }
  const length = parseInt(hex.slice(4, PACKED_STRING_HEADER_LENGTH), 16);
  const body = hex.slice(PACKED_STRING_HEADER_LENGTH);
  return body.length === length * 2 ? inspectText(body) : undefined;
};

/** The text of a payload, a packed string when it starts with 05, as `inspectText` finds it. */
export const inspectPayloadText = (hex: string): InspectedText | undefined =>
  hex.startsWith("05") ? inspectPackedString(hex) : inspectText(hex);

const SHOWN_ESCAPED = new RegExp(`${CONTROL.source}|${HIDDEN_FORMATTING.source}`, "gu");

/**
 * Writes the control and hidden formatting characters of a decoded value as `\u{…}`, so that
 * strings inside data shown as JSON look as they are signed. JSON already escapes C0 and DEL.
 */
export const escapeHiddenCharacters = (shown: string): string =>
  shown.replace(
    SHOWN_ESCAPED,
    character => `\\u{${(character.codePointAt(0) ?? 0).toString(16).toUpperCase()}}`
  );

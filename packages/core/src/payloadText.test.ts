import { SigningType } from "@maroni/utils";

import { decodeBeaconPayload } from "./decodeBeaconPayload";
import { escapeHiddenCharacters, inspectPayloadText, inspectText } from "./payloadText";
import { formatPreflightDisplay } from "./security/formatPreflight";
import { runPayloadPreflight } from "./security/preflightChecks";

const utf8Hex = (text: string) =>
  Array.from(new TextEncoder().encode(text), byte => byte.toString(16).padStart(2, "0")).join("");

// 05 (packed), 01 (string), the length in four bytes, the bytes.
const packed = (text: string) => {
  const hex = utf8Hex(text);
  return `0501${(hex.length / 2).toString(16).padStart(8, "0")}${hex}`;
};

const ADDRESS = "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h";
const signIn = (site: string) =>
  `Tezos Signed Message: ${site} 2026-12-11T10:00:00Z ${site} would like you to sign in with ${ADDRESS}.`;

// What the dialog shows and what the check says, for the same payload.
const shownAndChecked = (payload: string) => {
  const report = runPayloadPreflight({ payload, signingType: SigningType.MICHELINE });
  return {
    shown: decodeBeaconPayload(payload, SigningType.MICHELINE),
    verdict: report.verdict,
    kind: report.classification.kind,
    codes: report.findings.map(({ code }) => code),
    needsAcknowledgement: formatPreflightDisplay(report).requiresAcknowledgement,
  };
};

describe("readable text of a payload to sign", () => {
  it.each([
    ["Arabic", "أرسل ١٠ تيز إلى سارة"],
    ["Hebrew", "שלום עולם, אני מאשר את ההעברה"],
    ["Persian with a zero width non-joiner", "می\u200Cخواهم ۱۰ تز بفرستم"],
    ["Devanagari with a zero width joiner", "क्\u200Dष नमस्ते"],
    ["mixed directions with right-to-left marks", "Pay 10 XTZ to \u200Fשרה\u200F (order 42)"],
    ["an Arabic letter mark", "رقم\u061C 42"],
    ["an emoji sequence with joiners", "Family 👨\u200D👩\u200D👧 and a 🏳️\u200D🌈 flag"],
    ["a sign-in message", signIn("mydapp.com")],
  ])("shows %s as text, and the check finds nothing", (_, text) => {
    const { shown, verdict, codes } = shownAndChecked(packed(text));

    expect(shown).toEqual({ result: text });
    expect(verdict).toBe("clear");
    expect(codes).toEqual([]);
  });

  it("keeps a sign-in message a sign-in message", () => {
    expect(shownAndChecked(packed(signIn("mydapp.com"))).kind).toBe("siwt");
  });

  // With a right-to-left override, "moc.lapyap-nigol" is displayed as "login-paypal.com".
  it("shows a right-to-left override that hides another domain as hexadecimal, and warns", () => {
    const payload = packed(signIn("\u202Emoc.lapyap-nigol\u202C"));

    const { shown, verdict, kind, codes, needsAcknowledgement } = shownAndChecked(payload);

    expect(shown).toEqual({
      result: payload,
      error: "The payload is not readable text and could not be decoded.",
    });
    // A caution, as for other data the user cannot read: never "No problems found".
    expect(verdict).toBe("warn");
    expect(needsAcknowledgement).toBe(false);
    expect(kind).toBe("opaque_hex");
    expect(codes).toEqual(["HIDDEN_FORMATTING_PAYLOAD"]);
    expect(
      runPayloadPreflight({ payload, signingType: SigningType.MICHELINE }).findings[0]?.detail
    ).toMatch(
      /^This message contains hidden formatting characters, so it is shown as hexadecimal\./
    );
  });

  it.each([
    ["left-to-right embedding", 0x202a],
    ["right-to-left embedding", 0x202b],
    ["pop directional formatting", 0x202c],
    ["left-to-right override", 0x202d],
    ["right-to-left override", 0x202e],
    ["left-to-right isolate", 0x2066],
    ["right-to-left isolate", 0x2067],
    ["first strong isolate", 0x2068],
    ["pop directional isolate", 0x2069],
    ["soft hyphen", 0x00ad],
    ["zero width space", 0x200b],
    ["word joiner", 0x2060],
    ["zero width no-break space inside the text", 0xfeff],
    ["tag letter", 0xe0041],
    ["cancel tag", 0xe007f],
  ])("does not show text with a %s as text", (_, codePoint) => {
    const text = `pay${String.fromCodePoint(codePoint)}pal.com`;

    expect(inspectText(utf8Hex(text))).toEqual({ text, hasHiddenFormatting: true });
    const { shown, codes } = shownAndChecked(packed(text));
    expect(shown.error).toBeDefined();
    expect(codes).toEqual(["HIDDEN_FORMATTING_PAYLOAD"]);
  });

  it.each([0x80, 0x85, 0x9b, 0x9f])("does not count the C1 control %i as text", codePoint => {
    const text = `Send 10${String.fromCodePoint(codePoint)} XTZ`;

    expect(inspectText(utf8Hex(text))).toBeUndefined();
    const { shown, verdict, codes } = shownAndChecked(packed(text));
    expect(shown.error).toBeDefined();
    expect(verdict).toBe("warn");
    expect(codes).not.toContain("HIDDEN_FORMATTING_PAYLOAD");
  });

  it("reads past a byte order mark at the start, which decoding drops", () => {
    expect(inspectPayloadText(utf8Hex("\uFEFFHello"))).toEqual({
      text: "Hello",
      hasHiddenFormatting: false,
    });
  });

  it("writes hidden characters inside decoded data as escapes", () => {
    expect(escapeHiddenCharacters('{"string":"a\u202Eb\u0085c"}')).toBe(
      '{"string":"a\\u{202E}b\\u{85}c"}'
    );
    expect(escapeHiddenCharacters("emoji 👨\u200D👩 and שלום")).toBe("emoji 👨\u200D👩 and שלום");
  });
});

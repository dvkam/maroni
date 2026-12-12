import { SigningType } from "@ecadlabs/beacon-wallet";

import { decodeBeaconPayload } from "./decodeBeaconPayload";
import { getSigningTypeFromPayload } from "./signingType";
import { classifyPayload } from "./security/payloadClassifier";

const NOT_DECODED = "The payload is not readable text and could not be decoded.";

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

const utf8Hex = (text: string) => toHex(new TextEncoder().encode(text));

// 05 (packed), 01 (string), the length in four bytes, the bytes.
const packedString = (bytesHex: string) =>
  `0501${(bytesHex.length / 2).toString(16).padStart(8, "0")}${bytesHex}`;

describe("decodeBeaconPayload", () => {
  const emptyPayload = "";

  describe.each([
    ["ASCII", "Tezos Signed Message: mydapp.com 2021-01-14T15:16:04Z Hello world!"],
    ["UTF-8 beyond ASCII", "Send 10 €"],
    ["mixed scripts", "Grüße, Привет, 你好, مرحبا, 👋\nline two"],
  ])("shows %s text as text", (_, text) => {
    it.each([
      ["a packed string", SigningType.MICHELINE, packedString(utf8Hex(text))],
      ["raw bytes", SigningType.RAW, utf8Hex(text)],
    ])("in %s", (__, signingType, payload) => {
      expect(decodeBeaconPayload(payload, signingType)).toEqual({ result: text });
      // The check before signing calls the same bytes a readable message.
      expect(classifyPayload(payload, signingType).findings).toEqual([]);
    });
  });

  it.each([
    ["an invalid UTF-8 sequence", "c328"],
    ["a lone continuation byte", "80"],
    ["an unfinished sequence", "e282"],
  ])("keeps %s in hexadecimal, as the check does", (_, invalid) => {
    for (const [signingType, payload] of [
      [SigningType.MICHELINE, packedString(`${utf8Hex("Send 10 ")}${invalid}`)],
      [SigningType.RAW, `${utf8Hex("Send 10 ")}${invalid}`],
    ] as const) {
      expect(decodeBeaconPayload(payload, signingType)).toEqual({
        result: payload,
        error: NOT_DECODED,
      });
      expect(classifyPayload(payload, signingType).classification.kind).toBe("opaque_hex");
    }
  });

  it("keeps a string with control characters in hexadecimal", () => {
    const payload =
      "05010000004354657a6f73205369676e6564204d6573736167653a20496e76616c696420555446383a20c380c2afc3bfc3bec3bd3b204e6f6e7072696e7461626c653a20000115073b";

    expect(getSigningTypeFromPayload(payload)).toEqual(SigningType.MICHELINE);
    expect(decodeBeaconPayload(payload, SigningType.MICHELINE)).toEqual({
      result: payload,
      error: NOT_DECODED,
    });
  });

  it("shows packed data that is not a string as Micheline JSON", () => {
    // Pair "a" 1, packed.
    const payload = "0507070100000001610001";

    expect(decodeBeaconPayload(payload, SigningType.MICHELINE)).toEqual({
      result: JSON.stringify({ prim: "Pair", args: [{ string: "a" }, { int: "1" }] }),
    });
  });

  it("keeps text with hidden formatting in hexadecimal", () => {
    // A right-to-left override that shows "moc.elpmaxe" as "example.com".
    const raw = utf8Hex("Sign in to \u202Emoc.elpmaxe");

    expect(decodeBeaconPayload(raw, SigningType.RAW)).toEqual({ result: raw, error: NOT_DECODED });
    expect(decodeBeaconPayload(packedString(raw), SigningType.MICHELINE)).toEqual({
      result: packedString(raw),
      error: NOT_DECODED,
    });
  });

  it("writes hidden formatting inside packed data as escapes", () => {
    // Pair "a<right-to-left override>b" 1, packed.
    const payload = "050707010000000561e280ae620001";

    expect(decodeBeaconPayload(payload, SigningType.MICHELINE)).toEqual({
      result: '{"prim":"Pair","args":[{"string":"a\\u{202E}b"},{"int":"1"}]}',
    });
  });

  it("keeps an operation in hexadecimal, even one whose bytes spell text", () => {
    const operation = `03${utf8Hex("Hello world!")}`;

    expect(decodeBeaconPayload(operation, SigningType.OPERATION)).toEqual({
      result: operation,
      error: NOT_DECODED,
    });
    expect(decodeBeaconPayload(operation, SigningType.RAW)).toEqual({
      result: operation,
      error: NOT_DECODED,
    });
  });

  it.each([SigningType.MICHELINE, SigningType.OPERATION])(
    "keeps bytes that are not text in hexadecimal for %s",
    signingType => {
      const payload =
        "010000004254657a6f73205369676e6564204d6573736167653a206d79646170702e636f6d20323032312d30312d31345431353a31363a30345a2048656c6c6f20776f726c6421";

      expect(decodeBeaconPayload(payload, signingType)).toEqual({
        error: NOT_DECODED,
        result: payload,
      });
    }
  );

  it("decodes a forged operation sent for raw signing", () => {
    const raw =
      "95564d877fe9b5d1f90ad501799e63d25ed0f676381b7b4678f404c9e1d8bd9a6c00e7cf51bc4b6068aae1f385c22c85ec281eba46ecac02ddfd940580bd3fe0d403c096b1020000e7cf51bc4b6068aae1f385c22c85ec281eba46ec00";
    const result = JSON.stringify({
      branch: "BLr3xAWdfd7BEnhUXU7vzcTBMy52upMWLiLDvwd8VdHyzKnmho4",
      contents: [
        {
          kind: "transaction",
          source: "tz1gmj9EBXqQqQBmEVaCHBfunPJ67N82YJcz",
          fee: "300",
          counter: "10829533",
          gas_limit: "1040000",
          storage_limit: "60000",
          amount: "5000000",
          destination: "tz1gmj9EBXqQqQBmEVaCHBfunPJ67N82YJcz",
        },
      ],
    });

    expect(getSigningTypeFromPayload(raw)).toEqual(SigningType.RAW);
    expect(decodeBeaconPayload(raw, SigningType.RAW)).toEqual({ result });
  });

  it.each([
    [
      "a packed string whose length is wrong",
      "050100000053254657a6f73205369676e6564204d6573736167653a20696e76616c69642e",
    ],
    ["a truncated packed string", "0501000000"],
    ["characters that are not hexadecimal", "0301ZZZZ"],
  ])("keeps %s as it came", (_, payload) => {
    expect(decodeBeaconPayload(payload, SigningType.RAW)).toEqual({
      result: payload,
      error: NOT_DECODED,
    });
  });

  it("logs nothing for a payload it cannot decode", () => {
    const consoleError = vi.spyOn(console, "error");

    decodeBeaconPayload("0501000000", SigningType.RAW);
    decodeBeaconPayload("c328", SigningType.RAW);
    decodeBeaconPayload("0301ZZZZ", SigningType.OPERATION);

    expect(consoleError).not.toHaveBeenCalled();
  });

  it("handles an empty payload", () => {
    expect(getSigningTypeFromPayload(emptyPayload)).toEqual(SigningType.RAW);
    expect(decodeBeaconPayload(emptyPayload, SigningType.RAW)).toEqual({
      result: emptyPayload,
    });
  });
});

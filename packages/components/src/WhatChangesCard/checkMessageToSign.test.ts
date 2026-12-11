import type * as Core from "@maroni/core";
import { getSigningTypeFromPayload, runPayloadPreflight } from "@maroni/core";

import { checkMessageToSign } from "./checkMessageToSign";
import { isSigningGated } from "./whatChangesCheck";

vi.mock("@maroni/core", async () => {
  const actual = await vi.importActual<typeof Core>("@maroni/core");
  return { ...actual, runPayloadPreflight: vi.fn(actual.runPayloadPreflight) };
});

const payload = "48656c6c6f";
const signingType = getSigningTypeFromPayload(payload);

describe("checkMessageToSign", () => {
  beforeEach(() => {
    vi.mocked(runPayloadPreflight).mockClear();
  });

  it("ends as a failed check that does not hold signing back when the check throws", () => {
    vi.mocked(runPayloadPreflight).mockImplementationOnce(() => {
      throw new Error("unexpected");
    });

    const check = checkMessageToSign({ payload, signingType });

    expect(check).toEqual({ state: "failed" });
    expect(isSigningGated(check, false)).toBe(false);
  });

  it("passes a verified origin on, and an empty one as none", () => {
    checkMessageToSign({ payload, signingType, verifiedOrigin: " " });
    checkMessageToSign({ payload, signingType, verifiedOrigin: "mydapp.com" });

    expect(vi.mocked(runPayloadPreflight).mock.calls.map(([input]) => input.originUrl)).toEqual([
      undefined,
      "mydapp.com",
    ]);
  });
});

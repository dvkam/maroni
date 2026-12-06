import { TEZ } from "./constants";

describe("TEZ", () => {
  it("should return XTZ by default", () => {
    expect(TEZ).toBe("XTZ");
  });

  it("should return XTZ for iOS", async () => {
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 14_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)",
    });

    try {
      vi.resetModules();
      const constants = await import("./constants");
      expect(constants.TEZ).toBe("XTZ");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

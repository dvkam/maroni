import * as tzkt from "@maroni/tzkt";

import * as chains from "./index";

describe("@maroni/chains", () => {
  it("re-exports the @maroni/tzkt client without duplicating implementations", () => {
    const tzktEntries = Object.entries(tzkt);
    const chainsMap = new Map(Object.entries(chains));

    expect(tzktEntries.length).toBeGreaterThan(0);

    for (const [key, value] of tzktEntries) {
      expect(chainsMap.has(key)).toBe(true);
      expect(chainsMap.get(key)).toBe(value);
    }

    expect(chains.getLatestBlock).toBe(tzkt.getLatestBlock);
    expect(chains.withRateLimit).toBe(tzkt.withRateLimit);
    expect(chains.getAccounts).toBe(tzkt.getAccounts);
    expect(chains.getBakers).toBe(tzkt.getBakers);
    expect(chains.NFTSchema).toBe(tzkt.NFTSchema);
  });
});

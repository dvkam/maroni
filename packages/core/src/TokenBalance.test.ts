import { fa1Token } from "@maroni/test-utils";

import {
  type NFTBalance,
  type NFTBalanceWithOwner,
  fromRawTokenBalance,
  sortedByLastUpdate,
} from "./TokenBalance";

const makeNftBalance = (id: number, lastLevel: number): NFTBalance => ({
  id,
  lastLevel,
  type: "nft",
  contract: "KT1GVhG7dQNjPAt4FNBNmc9P9zpiQex4Mxob",
  tokenId: String(id),
  balance: "1",
  displayUri: "ipfs://example",
  metadata: { displayUri: "ipfs://example" },
  totalSupply: "1",
});

const makeNftBalanceWithOwner = (
  id: number,
  lastLevel: number,
  owner: string
): NFTBalanceWithOwner => ({
  ...makeNftBalance(id, lastLevel),
  owner,
});

describe("TokenBalance", () => {
  describe("fromRawTokenBalance", () => {
    it("parses token & its balance", () => {
      expect(fromRawTokenBalance(fa1Token)).toEqual({
        type: "fa1.2",
        contract: "KT1UCPcXExqEYRnfoXWYvBkkn5uPjn8TBTEe",
        tokenId: "0",
        balance: "443870",
        lastLevel: 1365863,
      });
    });

    it("returns null if balance is absent", () => {
      expect(fromRawTokenBalance({ ...fa1Token, balance: null })).toEqual(null);
    });

    it("returns null if token is invalid", () => {
      expect(
        fromRawTokenBalance({
          ...fa1Token,
          token: { ...fa1Token.token, standard: "unknown", contract: { address: "" } },
          balance: "1",
        })
      ).toEqual(null);
    });
  });

  describe("sortedByLastUpdate", () => {
    it("sorts by lastLevel desc, id asc, owner asc", () => {
      const nfts = [
        makeNftBalanceWithOwner(5, 3, "tz1"),
        makeNftBalanceWithOwner(38, 1, "tz3"),
        makeNftBalanceWithOwner(22, 2, "tz2"),
        makeNftBalanceWithOwner(23, 2, "tz2"),
        makeNftBalanceWithOwner(23, 2, "tz1"),
        makeNftBalanceWithOwner(14, 4, "tz1"),
      ];

      expect(
        sortedByLastUpdate(nfts).map(({ id, lastLevel, owner }) => ({ id, lastLevel, owner }))
      ).toEqual([
        { id: 14, lastLevel: 4, owner: "tz1" },
        { id: 5, lastLevel: 3, owner: "tz1" },
        { id: 22, lastLevel: 2, owner: "tz2" },
        { id: 23, lastLevel: 2, owner: "tz1" },
        { id: 23, lastLevel: 2, owner: "tz2" },
        { id: 38, lastLevel: 1, owner: "tz3" },
      ]);
    });

    it("can sort without an owner", () => {
      const nfts = [
        makeNftBalance(5, 3),
        makeNftBalance(38, 1),
        makeNftBalance(22, 2),
        makeNftBalance(23, 2),
        makeNftBalance(14, 4),
      ];

      expect(sortedByLastUpdate(nfts).map(({ id, lastLevel }) => ({ id, lastLevel }))).toEqual([
        { id: 14, lastLevel: 4 },
        { id: 5, lastLevel: 3 },
        { id: 22, lastLevel: 2 },
        { id: 23, lastLevel: 2 },
        { id: 38, lastLevel: 1 },
      ]);
    });
  });
});

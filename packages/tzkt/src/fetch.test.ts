import {
  blocksGet,
  delegatesGet,
  operationsGetByHash,
  operationsGetDelegations,
  operationsGetOriginations,
  operationsGetTransactions,
  quotesGetLast,
  tokensGetTokenBalances,
  tokensGetTokenTransfers,
} from "@tzkt/sdk-api";
import { DefaultNetworks, mockImplicitAddress } from "@maroni/tezos";

import {
  getAccounts,
  getAccountsWithLevel,
  getBakers,
  getCombinedOperations,
  getDelegations,
  getLatestBlock,
  getOperationsByHash,
  getOriginations,
  getRelatedTokenTransfers,
  getStakingOperations,
  getTezosPriceInUSD,
  getTokenBalances,
  getTokenTransfers,
  getTransactions,
} from "./fetch";

vi.mock("@tzkt/sdk-api", () => ({
  tokensGetTokenBalances: vi.fn(),
  operationsGetTransactions: vi.fn(),
  operationsGetDelegations: vi.fn(),
  operationsGetOriginations: vi.fn(),
  tokensGetTokenTransfers: vi.fn(),
  quotesGetLast: vi.fn(),
  blocksGet: vi.fn(),
  delegatesGet: vi.fn(),
  operationsGetByHash: vi.fn(),
}));

describe("tezos utils fetch", () => {
  describe.each([DefaultNetworks[0]!])("on $name", network => {
    test("getTezosPriceInUSD", async () => {
      vi.mocked(quotesGetLast).mockResolvedValue({ usd: 1000000 });

      await expect(getTezosPriceInUSD()).resolves.toBe(1000000);

      expect(quotesGetLast).toHaveBeenCalledTimes(1);
    });

    test("getTokenBalances", async () => {
      vi.mocked(tokensGetTokenBalances).mockResolvedValue([]);
      await getTokenBalances([mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh], network);
      expect(tokensGetTokenBalances).toHaveBeenCalledWith(
        {
          account: { in: [`${mockImplicitAddress(0).pkh},${mockImplicitAddress(1).pkh}`] },
          balance: { gt: "0" },
          limit: 10000,
        },
        {
          baseUrl: network.tzktApiUrl,
        }
      );
    });

    describe("getRelatedTokenTransfers", () => {
      it("doesn't call API if the transactionsIds is empty", async () => {
        vi.mocked(tokensGetTokenTransfers);
        expect(await getRelatedTokenTransfers([], network)).toEqual([]);
        expect(tokensGetTokenTransfers).not.toHaveBeenCalled();
      });

      it("calls tokensGetTokenTransfers", async () => {
        vi.mocked(tokensGetTokenTransfers).mockResolvedValue([]);
        await getRelatedTokenTransfers([1, 2, 3], network);
        expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
          {
            transactionId: { in: ["1,2,3"] },
          },
          {
            baseUrl: network.tzktApiUrl,
          }
        );
      });
    });

    test("getLatestBlock", async () => {
      vi.mocked(blocksGet).mockResolvedValue([{ level: 123, cycle: 5 }]);

      const res = await getLatestBlock(network);

      expect(blocksGet).toHaveBeenCalledWith(
        { limit: 1, select: { fields: ["level,cycle"] }, sort: { desc: "id" } },
        { baseUrl: network.tzktApiUrl }
      );
      expect(res).toEqual({ level: 123, cycle: 5 });
    });

    test("gets active bakers and sorts by staking balance locally", async () => {
      const first = mockImplicitAddress(0).pkh;
      const second = mockImplicitAddress(1).pkh;
      vi.mocked(delegatesGet).mockResolvedValue([
        { type: "delegate", address: first, stakingBalance: 5 },
        { type: "delegate", address: second, alias: "Second baker", stakingBalance: 20 },
      ]);

      await expect(getBakers(network)).resolves.toEqual([
        { address: second, name: "Second baker", stakingBalance: 20 },
        { address: first, name: "Unknown baker", stakingBalance: 5 },
      ]);
      expect(delegatesGet).toHaveBeenCalledWith(
        {
          active: { eq: true },
          limit: 10000,
          select: { fields: ["address,alias,stakingBalance"] },
        },
        { baseUrl: network.tzktApiUrl }
      );
    });

    test("getAccounts", async () => {
      vi.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify([])));
      await getAccounts([mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh], network);

      expect(fetch).toHaveBeenCalledWith(
        `${network.tzktApiUrl}/v1/accounts?address.in=tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h%2Ctz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf` +
          "&select.fields=address%2Cbalance%2Cdelegate%2CstakedBalance%2CunstakedBalance%2CrollupBonds%2CsmartRollupBonds%2CtokenBalancesCount%2CtokenTransfersCount"
      );
    });

    test("getAccountsWithLevel reports the block level TzKT sent with the balances", async () => {
      vi.spyOn(global, "fetch").mockResolvedValue(
        new Response(JSON.stringify([]), { headers: { "Tzkt-Level": "16157618" } })
      );

      await expect(getAccountsWithLevel([mockImplicitAddress(0).pkh], network)).resolves.toEqual({
        accounts: [],
        level: 16157618,
      });
    });

    test.each([undefined, "", "0", "-5", "1.5", "abc"])(
      "getAccountsWithLevel ignores the unusable level header %j",
      async header => {
        vi.spyOn(global, "fetch").mockResolvedValue(
          new Response(
            JSON.stringify([]),
            header === undefined ? {} : { headers: { "Tzkt-Level": header } }
          )
        );

        await expect(getAccountsWithLevel([mockImplicitAddress(0).pkh], network)).resolves.toEqual({
          accounts: [],
          level: undefined,
        });
      }
    );

    test("getAccounts still returns just the accounts", async () => {
      vi.spyOn(global, "fetch").mockResolvedValue(
        new Response(JSON.stringify([]), { headers: { "Tzkt-Level": "7" } })
      );

      await expect(getAccounts([mockImplicitAddress(0).pkh], network)).resolves.toEqual([]);
    });

    test("rejects an indexer outage while fetching account balances", async () => {
      const request = vi
        .spyOn(global, "fetch")
        .mockImplementation(async () =>
          Promise.resolve(Response.json({ message: "Temporary outage" }, { status: 503 }))
        );

      await expect(getAccounts([mockImplicitAddress(0).pkh], network)).rejects.toThrow("503");
      expect(request).toHaveBeenCalledTimes(4);
    });

    test("rejects an unexpected account response instead of reporting an empty result", async () => {
      vi.spyOn(global, "fetch").mockImplementation(async () => Promise.resolve(Response.json({})));

      await expect(getAccounts([mockImplicitAddress(0).pkh], network)).rejects.toThrow(
        "Expected a list in the TzKT response"
      );
    });

    test("getStakingOperations", async () => {
      vi.spyOn(global, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify([
            {
              type: "staking",
              id: 287926408708096,
              level: 6077470,
              action: "stake",
            },

            {
              type: "staking",
              id: 287926408708096,
              level: 6077470,
              action: "unstake",
            },

            {
              type: "staking",
              id: 287926408708096,
              level: 6077470,
              action: "finalize",
            },
          ])
        )
      );

      const result = await getStakingOperations(
        [mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh],
        network,
        { limit: 100, offset: { cr: 1 }, sort: { asc: "id" } }
      );

      expect(fetch).toHaveBeenCalledWith(
        `${network.tzktApiUrl}/v1/operations/staking?limit=100` +
          "&sender.in=tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h%2Ctz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf&sort.asc=id&offset.cr=1"
      );

      expect(result).toEqual([
        {
          id: 287926408708096,
          level: 6077470,
          action: "stake",
          type: "stake",
        },

        {
          id: 287926408708096,
          level: 6077470,
          action: "unstake",
          type: "unstake",
        },

        {
          id: 287926408708096,
          level: 6077470,
          action: "finalize",
          type: "finalize",
        },
      ]);
    });

    test("getDelegations", async () => {
      vi.mocked(operationsGetDelegations).mockResolvedValue([]);
      await getDelegations([mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh], network, {
        sort: { desc: "id" },
        limit: 100,
        offset: { cr: 123 },
      });

      expect(operationsGetDelegations).toHaveBeenCalledWith(
        {
          offset: { cr: 123 },
          limit: 100,
          sender: {
            in: ["tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h,tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf"],
          },
          sort: { desc: "id" },
        },
        { baseUrl: network.tzktApiUrl }
      );
    });

    test("getOriginations", async () => {
      vi.mocked(operationsGetOriginations).mockResolvedValue([]);
      await getOriginations([mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh], network, {
        sort: { asc: "id" },
        limit: 100,
        offset: { cr: 123 },
      });

      expect(operationsGetOriginations).toHaveBeenCalledWith(
        {
          offset: { cr: 123 },
          limit: 100,
          sender: {
            in: ["tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h,tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf"],
          },
          sort: { asc: "id" },
        },
        { baseUrl: network.tzktApiUrl }
      );
    });

    test("getTransactions", async () => {
      vi.mocked(operationsGetTransactions).mockResolvedValue([]);
      await getTransactions([mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh], network, {
        sort: { asc: "id" },
        limit: 100,
        offset: { cr: 123 },
      });

      expect(operationsGetTransactions).toHaveBeenCalledWith(
        {
          offset: { cr: 123 },
          limit: 100,
          anyof: {
            fields: ["sender", "target", "initiator"],
            in: ["tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h,tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf"],
          },
          sort: { asc: "id" },
        },
        { baseUrl: network.tzktApiUrl }
      );
    });

    test("getTokenTransfers", async () => {
      vi.mocked(tokensGetTokenTransfers).mockResolvedValue([]);
      await getTokenTransfers([mockImplicitAddress(0).pkh, mockImplicitAddress(1).pkh], network, {
        sort: { asc: "id" },
        limit: 100,
        offset: { cr: 123 },
      });

      expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
        {
          offset: { cr: 123 },
          limit: 100,
          anyof: {
            fields: ["from", "to"],
            in: ["tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h,tz1UZFB9kGauB6F5c2gfJo4hVcvrD8MeJ3Vf"],
          },
          sort: { asc: "id" },
        },
        { baseUrl: network.tzktApiUrl }
      );
    });

    it("getOperationsByHash", async () => {
      vi.mocked(operationsGetByHash).mockResolvedValue([]);
      await getOperationsByHash("hash1", network);
      expect(operationsGetByHash).toHaveBeenCalledWith(
        "hash1",
        {},
        { baseUrl: network.tzktApiUrl }
      );
    });

    describe("getCombinedOperations", () => {
      beforeEach(() => {
        vi.mocked(operationsGetTransactions).mockResolvedValue([]);
        vi.mocked(operationsGetDelegations).mockResolvedValue([]);
        vi.mocked(operationsGetOriginations).mockResolvedValue([]);
        vi.mocked(tokensGetTokenTransfers).mockResolvedValue([]);
        vi.spyOn(global, "fetch").mockImplementation(async () => {
          await Promise.resolve();
          return new Response(JSON.stringify([]));
        });
      });

      describe("request options", () => {
        describe("lastId", () => {
          it("uses the provided value", async () => {
            await getCombinedOperations([mockImplicitAddress(0).pkh], network, { lastId: 1234 });
            expect(operationsGetTransactions).toHaveBeenCalledWith(
              expect.objectContaining({ offset: { cr: 1234 } }),
              { baseUrl: network.tzktApiUrl }
            );
            expect(operationsGetDelegations).toHaveBeenCalledWith(
              expect.objectContaining({ offset: { cr: 1234 } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(operationsGetOriginations).toHaveBeenCalledWith(
              expect.objectContaining({ offset: { cr: 1234 } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
              expect.objectContaining({ offset: { cr: 1234 } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
          });

          it("doesn't define the offset if none is provided", async () => {
            await getCombinedOperations([mockImplicitAddress(0).pkh], network);
            for (const fn of [
              operationsGetTransactions,
              operationsGetDelegations,
              operationsGetOriginations,
              tokensGetTokenTransfers,
            ]) {
              const call = vi.mocked(fn).mock.calls[0];
              expect(call?.[0]).not.toHaveProperty("offset");
              expect(call?.[1]).toEqual({ baseUrl: network.tzktApiUrl });
            }
          });
        });

        describe("limit", () => {
          it("uses the provided value", async () => {
            await getCombinedOperations([mockImplicitAddress(0).pkh], network, { limit: 123 });
            expect(operationsGetTransactions).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 123 }),
              { baseUrl: network.tzktApiUrl }
            );
            expect(operationsGetDelegations).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 123 }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(operationsGetOriginations).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 123 }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );

            expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 123 }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
          });

          it("defines a default limit if none is provided", async () => {
            await getCombinedOperations([mockImplicitAddress(0).pkh], network);
            expect(operationsGetTransactions).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 100 }),
              { baseUrl: network.tzktApiUrl }
            );
            expect(operationsGetDelegations).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 100 }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(operationsGetOriginations).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 100 }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
              expect.objectContaining({ limit: 100 }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
          });
        });

        describe("sort", () => {
          it("uses the provided value", async () => {
            await getCombinedOperations([mockImplicitAddress(0).pkh], network, { sort: "asc" });
            expect(operationsGetTransactions).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { asc: "id" } }),
              { baseUrl: network.tzktApiUrl }
            );
            expect(operationsGetDelegations).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { asc: "id" } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(operationsGetOriginations).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { asc: "id" } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { asc: "id" } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
          });

          it("defines a default sort if none is provided", async () => {
            await getCombinedOperations([mockImplicitAddress(0).pkh], network);
            expect(operationsGetTransactions).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { desc: "id" } }),
              { baseUrl: network.tzktApiUrl }
            );
            expect(operationsGetDelegations).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { desc: "id" } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(operationsGetOriginations).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { desc: "id" } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
            expect(tokensGetTokenTransfers).toHaveBeenCalledWith(
              expect.objectContaining({ sort: { desc: "id" } }),
              {
                baseUrl: network.tzktApiUrl,
              }
            );
          });
        });
      });

      it("always returns the provided limit at most", async () => {
        const operations = [];
        for (let i = 11; i > 0; i--) {
          operations.push({ id: i, type: "origination" });
        }
        vi.mocked(operationsGetTransactions).mockResolvedValue([]);
        vi.mocked(operationsGetDelegations).mockResolvedValue([]);
        vi.mocked(tokensGetTokenTransfers).mockResolvedValue([]);
        vi.mocked(operationsGetOriginations).mockResolvedValue(operations);

        const res = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
          limit: 5,
        });
        expect(res).toEqual(operations.slice(0, 5));

        const res2 = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
          limit: 11,
        });
        expect(res2).toEqual(operations);
      });

      describe("responses alignment", () => {
        test("the most recent records come from one source", async () => {
          const delegations = [
            { id: 1, type: "delegation" },
            { id: 2, type: "delegation" },
            { id: 3, type: "delegation" },
          ];
          const originations = [
            { id: 4, type: "origination" },
            { id: 5, type: "origination" },
            { id: 6, type: "origination" },
          ];
          const transactions = [
            { id: 7, type: "transaction" },
            { id: 8, type: "transaction" },
            { id: 10, type: "transaction" },
          ];
          const tokenTransfers = [{ id: 9 }, { id: 11 }];

          vi.mocked(operationsGetTransactions).mockResolvedValue(transactions);
          vi.mocked(operationsGetDelegations).mockResolvedValue(delegations);
          vi.mocked(operationsGetOriginations).mockResolvedValue(originations);
          vi.mocked(tokensGetTokenTransfers).mockResolvedValue(tokenTransfers);

          const res = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
            limit: 3,
          });
          expect(res).toEqual([
            { id: 11, type: "token_transfer" },
            { id: 10, type: "transaction" },
            { id: 9, type: "token_transfer" },
          ]);
        });

        test("results are interleaved", async () => {
          const delegations = [
            { id: 1, type: "delegation" },
            { id: 21, type: "delegation" },
            { id: 51, type: "delegation" },
          ];
          const originations = [
            { id: 2, type: "origination" },
            { id: 55, type: "origination" },
          ];
          const transactions = [
            { id: 5, type: "transaction" },
            { id: 8, type: "transaction" },
          ];
          const tokenTransfers = [{ id: 15 }, { id: 4 }];

          vi.mocked(operationsGetTransactions).mockResolvedValue(transactions);
          vi.mocked(operationsGetDelegations).mockResolvedValue(delegations);
          vi.mocked(operationsGetOriginations).mockResolvedValue(originations);
          vi.mocked(tokensGetTokenTransfers).mockResolvedValue(tokenTransfers);

          const res = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
            limit: 5,
          });
          expect(res).toEqual([
            { id: 55, type: "origination" },
            { id: 51, type: "delegation" },
            { id: 21, type: "delegation" },
            { id: 15, type: "token_transfer" },
            { id: 8, type: "transaction" },
          ]);

          const res2 = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
            limit: 500,
          });
          expect(res2).toEqual(
            [
              ...originations,
              ...delegations,
              ...transactions,
              { id: 15, type: "token_transfer" },
              { id: 4, type: "token_transfer" },
            ].toSorted((a, b) => b.id - a.id)
          );
        });

        test("with ascending sort", async () => {
          const delegations = [
            { id: 1, type: "delegation" },
            { id: 21, type: "delegation" },
            { id: 51, type: "delegation" },
          ];
          const originations = [
            { id: 2, type: "origination" },
            { id: 4, type: "origination" },
            { id: 55, type: "origination" },
          ];
          const transactions = [
            { id: 5, type: "transaction" },
            { id: 8, type: "transaction" },
            { id: 15, type: "transaction" },
          ];
          const tokenTransfers = [{ id: 0 }, { id: 88 }];

          vi.mocked(operationsGetTransactions).mockResolvedValue(transactions);
          vi.mocked(operationsGetDelegations).mockResolvedValue(delegations);
          vi.mocked(operationsGetOriginations).mockResolvedValue(originations);
          vi.mocked(tokensGetTokenTransfers).mockResolvedValue(tokenTransfers);

          const res = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
            limit: 5,
            sort: "asc",
          });
          expect(res).toEqual([
            { id: 0, type: "token_transfer" },
            { id: 1, type: "delegation" },
            { id: 2, type: "origination" },
            { id: 4, type: "origination" },
            { id: 5, type: "transaction" },
          ]);

          const res2 = await getCombinedOperations([mockImplicitAddress(0).pkh], network, {
            limit: 500,
            sort: "asc",
          });
          expect(res2).toEqual(
            [
              { id: 0, type: "token_transfer" },
              { id: 88, type: "token_transfer" },
              ...originations,
              ...delegations,
              ...transactions,
            ].toSorted((a, b) => a.id - b.id)
          );
        });
      });
    });
  });
});

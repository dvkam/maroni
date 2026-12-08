import { type QueryClient } from "@tanstack/react-query";
import { multisigOperationFixture, multisigsFixture } from "@maroni/multisig";
import { MAINNET } from "@maroni/tezos";

import { useGetPendingMultisigOperations } from "./multisig";
import { makeQueryClient, setPendingOperationsData } from "../queries";
import { type MaroniStore, makeStore } from "../store";
import { addTestAccounts, renderHook } from "../testUtils";

let store: MaroniStore;
let queryClient: QueryClient;
beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("useGetPendingMultisigOperations", () => {
  it("sorts operations by id", () => {
    const operation1 = multisigOperationFixture;
    const operation2 = { ...multisigOperationFixture, id: "2" };
    addTestAccounts(store, multisigsFixture, queryClient);
    setPendingOperationsData(queryClient, MAINNET, [operation1, operation2]);

    const {
      result: { current: getMultisigOperations },
    } = renderHook(() => useGetPendingMultisigOperations(), { store, queryClient });

    expect(getMultisigOperations(multisigsFixture[0]!)).toEqual([
      {
        id: "2",
        bigmapId: 0,
        rawActions:
          '[{"prim":"DROP"},{"prim":"NIL","args":[{"prim":"operation"}]},{"prim":"PUSH","args":[{"prim":"key_hash"},{"bytes":"005fd0a7ece135cecfd71fcf78cf6656d5047fb980"}]},{"prim":"IMPLICIT_ACCOUNT"},{"prim":"PUSH","args":[{"prim":"mutez"},{"int":"100000"}]},{"prim":"UNIT"},{"prim":"TRANSFER_TOKENS"},{"prim":"CONS"}]',
        approvals: [
          {
            pkh: "pkh",
            type: "implicit",
          },
        ],
      },
      {
        id: "1",
        bigmapId: 0,
        rawActions:
          '[{"prim":"DROP"},{"prim":"NIL","args":[{"prim":"operation"}]},{"prim":"PUSH","args":[{"prim":"key_hash"},{"bytes":"005fd0a7ece135cecfd71fcf78cf6656d5047fb980"}]},{"prim":"IMPLICIT_ACCOUNT"},{"prim":"PUSH","args":[{"prim":"mutez"},{"int":"100000"}]},{"prim":"UNIT"},{"prim":"TRANSFER_TOKENS"},{"prim":"CONS"}]',
        approvals: [
          {
            pkh: "pkh",
            type: "implicit",
          },
        ],
      },
    ]);
  });
});

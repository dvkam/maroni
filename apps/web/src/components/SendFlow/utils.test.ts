import { TezosToolkit } from "@taquito/taquito";
import { useDynamicModalContext } from "@maroni/components";
import {
  executeOperations,
  makeAccountOperations,
  mockImplicitAccount,
  mockTezOperation,
} from "@maroni/core";
import { addTestAccount, makeQueryClient, makeStore, mockToast, queryKeys } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { useSignPageHelpers } from "./utils";
import { act, renderHook } from "../../testUtils";

vi.mock("@maroni/components", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDynamicModalContext: vi.fn(),
}));

vi.mock("@maroni/core", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  executeOperations: vi.fn(),
}));

it("keeps an injected operation pending when its confirmation cannot open", async () => {
  const sender = mockImplicitAccount(0);
  const operations = {
    ...makeAccountOperations(sender, sender, [mockTezOperation(1)]),
    network: MAINNET,
    estimates: [],
  };
  const store = makeStore();
  addTestAccount(store, sender);
  const queryClient = makeQueryClient();
  const activityKey = queryKeys.operations(MAINNET, [sender.address.pkh]);
  queryClient.setQueryData(activityKey, { pages: [[]], pageParams: [undefined] });

  const openWith = vi.fn().mockRejectedValue(new Error("Confirmation unavailable"));
  const { useDynamicModalContext: useOriginalModalContext } = await vi.importActual<{
    useDynamicModalContext: typeof useDynamicModalContext;
  }>("@maroni/components");
  vi.mocked(useDynamicModalContext).mockImplementation(() => ({
    ...useOriginalModalContext(),
    openWith,
  }));
  const operation = { opHash: "test-operation" } as Awaited<ReturnType<typeof executeOperations>>;
  vi.mocked(executeOperations).mockResolvedValue(operation);
  const { result } = renderHook(() => useSignPageHelpers(operations), { store, queryClient });
  const toolkit = new TezosToolkit(MAINNET.rpcUrl);

  await act(async () => {
    expect(await result.current.onSign(toolkit)).toBe(operation);
  });
  expect(queryClient.getQueryData(activityKey)).toMatchObject({
    pages: [[{ hash: operation.opHash }]],
  });
  expect(mockToast).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Operation submitted", description: operation.opHash })
  );

  await act(async () => {
    expect(await result.current.onSign(toolkit)).toBe(operation);
  });
  expect(executeOperations).toHaveBeenCalledTimes(1);
});

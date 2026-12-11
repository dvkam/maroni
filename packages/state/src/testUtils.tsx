import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as testLib from "@testing-library/react";
import { type RawPkh } from "@maroni/tezos";
import { type PropsWithChildren, act } from "react";

import { makeQueryClient } from "./queries";
import { type MaroniStore, makeStore } from "./store";
import { MaroniStoreProvider } from "./storeContext";

export { addTestAccount, addTestAccounts, mockToast } from "./testFixtures";

const customRenderHook = <
  Result,
  Props,
  Q extends testLib.Queries = typeof testLib.queries,
  Container extends Element | DocumentFragment = HTMLElement,
  BaseElement extends Element | DocumentFragment = Container,
>(
  render: (initialProps: Props) => Result,
  options?: testLib.RenderHookOptions<Props, Q, Container, BaseElement> & {
    store?: MaroniStore;
    queryClient?: QueryClient;
  }
): testLib.RenderHookResult<Result, Props> & { store: MaroniStore; queryClient: QueryClient } => {
  const store = options?.store ?? makeStore();
  const queryClient = options?.queryClient ?? makeQueryClient();

  const Wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>
      <MaroniStoreProvider store={store}>{children}</MaroniStoreProvider>
    </QueryClientProvider>
  );

  return {
    store,
    queryClient,
    ...testLib.renderHook(render, { wrapper: Wrapper, ...options }),
  };
};

export const { waitFor } = testLib;
export { customRenderHook as renderHook, act };

export const fakeIsAccountRevealed = (revealedKeyPairs: { pkh: RawPkh }[]) => async (pkh: RawPkh) =>
  Promise.resolve(revealedKeyPairs.map(keyPair => keyPair.pkh).includes(pkh));

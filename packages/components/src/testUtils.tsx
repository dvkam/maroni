import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as testLib from "@testing-library/react";
import { type MaroniStore, MaroniStoreProvider, makeQueryClient, makeStore } from "@maroni/state";
import { type PropsWithChildren, type ReactNode, act } from "react";

import { DynamicModalContext, useDynamicModal } from "./components/DynamicDisclosure";
// oxlint-disable-next-line import/export
export * from "@testing-library/user-event";

const makeWrapper =
  (store: MaroniStore, queryClient: QueryClient) =>
  ({ children }: PropsWithChildren) => {
    const modalDisclosure = useDynamicModal();

    return (
      <QueryClientProvider client={queryClient}>
        <DynamicModalContext value={modalDisclosure}>
          <MaroniStoreProvider store={store}>{children}</MaroniStoreProvider>
          {modalDisclosure.content}
        </DynamicModalContext>
      </QueryClientProvider>
    );
  };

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

  return {
    store,
    queryClient,
    ...testLib.renderHook(render, { wrapper: makeWrapper(store, queryClient), ...options }),
  };
};

const customRender = <
  Q extends testLib.Queries = typeof testLib.queries,
  Container extends Element | DocumentFragment = HTMLElement,
  BaseElement extends Element | DocumentFragment = Container,
>(
  ui: ReactNode,
  options?: testLib.RenderOptions<Q, Container, BaseElement> & {
    store?: MaroniStore;
    queryClient?: QueryClient;
  }
): testLib.RenderResult<Q, Container, BaseElement> & {
  store: MaroniStore;
  queryClient: QueryClient;
} => {
  const store = options?.store ?? makeStore();
  const queryClient = options?.queryClient ?? makeQueryClient();

  return {
    store,
    queryClient,
    ...testLib.render(ui, { wrapper: makeWrapper(store, queryClient), ...options }),
  };
};

export { act, customRenderHook as renderHook, customRender as render };
export const { fireEvent, screen, waitFor, within } = testLib;

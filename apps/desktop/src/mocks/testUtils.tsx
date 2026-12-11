import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import * as testLib from "@testing-library/react";
import { DynamicModalContext, useDynamicModal } from "@maroni/components";
import { type MaroniStore, MaroniStoreProvider, makeQueryClient, makeStore } from "@maroni/state";
import {
  type PropsWithChildren,
  type ReactNode,
  act,
  createContext,
  useContext,
  useState,
} from "react";

import { MaroniTheme } from "../providers/MaroniTheme";
import {
  parseDesktopSearch,
  stringifyDesktopSearch,
  validateAccountsSearch,
} from "../searchParams";

const TestChildrenContext = createContext<ReactNode>(null);

const TestRootComponent = () => useContext(TestChildrenContext);

const createTestRouter = () => {
  const rootRoute = createRootRoute({
    component: TestRootComponent,
    validateSearch: validateAccountsSearch,
  });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/home", component: () => null }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/home/$ownerPkh/$nftId",
      component: () => null,
    }),
    createRoute({ getParentRoute: () => rootRoute, path: "/nfts", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/operations", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/tokens", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/address-book", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/help", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/batch", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/welcome", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/$", component: () => null }),
  ]);
  const testRouter = createRouter({
    routeTree,
    history: createHashHistory(),
    parseSearch: parseDesktopSearch,
    stringifySearch: stringifyDesktopSearch,
  });
  testRouter.stores.setMatches(
    testRouter.matchRoutes(testRouter.state.location.pathname, testRouter.state.location.search)
  );
  testRouter.stores.resolvedLocation.set(testRouter.state.location);
  return testRouter;
};

// can be used to spyOn the openWith and onClose methods
export const dynamicModalContextMock = {
  onClose: vi.fn(),
  openWith: vi.fn(),
  goBack: vi.fn(),
};

const makeWrapper =
  (store: MaroniStore, queryClient: QueryClient) =>
  ({ children }: PropsWithChildren) => {
    const dynamicModal = useDynamicModal();

    const openWith = dynamicModal.openWith;
    const onClose = dynamicModal.onClose;
    vi.spyOn(dynamicModal, "openWith").mockImplementation(async (...args) => {
      dynamicModalContextMock.openWith(...args);
      return openWith(...args);
    });
    vi.spyOn(dynamicModal, "onClose").mockImplementation((...args) => {
      dynamicModalContextMock.onClose(...args);
      return onClose(...args);
    });

    const [testRouter] = useState(() => createTestRouter());

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniTheme>
          <MaroniStoreProvider store={store}>
            <DynamicModalContext value={dynamicModal}>
              <TestChildrenContext
                value={
                  <>
                    {children}
                    {dynamicModal.content}
                  </>
                }
              >
                <RouterProvider router={testRouter} />
              </TestChildrenContext>
            </DynamicModalContext>
          </MaroniStoreProvider>
        </MaroniTheme>
      </QueryClientProvider>
    );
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

// re-export everything
// override render methods
export { customRender as render, customRenderHook as renderHook, act };
export const { fireEvent, screen, waitFor, within } = testLib;
// oxlint-disable-next-line import/export
export * from "@testing-library/user-event";

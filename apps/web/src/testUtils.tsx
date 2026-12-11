import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import * as testLib from "@testing-library/react";
import { type UserEvent } from "@testing-library/user-event";
import {
  DynamicDrawerContext,
  DynamicModalContext,
  useAppForm,
  useDynamicDrawer,
  useDynamicDrawerContext,
  useDynamicModal,
  useDynamicModalContext,
  useMultiFormStore,
} from "@maroni/components";
import { type MaroniStore, MaroniStoreProvider, makeQueryClient, makeStore } from "@maroni/state";
import {
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  act,
  createContext,
  useContext,
  useState,
} from "react";

import { validateWebRootSearch } from "./router";

const TestChildrenContext = createContext<ReactNode>(null);

const TestRootComponent = () => useContext(TestChildrenContext);

const createTestRouter = (initialPath = "/tokens") => {
  const rootRoute = createRootRoute({
    component: TestRootComponent,
    validateSearch: validateWebRootSearch,
  });
  const tokensRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/tokens",
    component: () => null,
  });
  const nftsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/nfts",
    component: () => null,
  });
  const earnRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/earn",
    component: () => null,
  });
  const activityRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/activity",
    component: () => null,
  });
  const catchAllRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/$",
    component: () => null,
  });
  const routeTree = rootRoute.addChildren([
    tokensRoute,
    nftsRoute,
    earnRoute,
    activityRoute,
    catchAllRoute,
  ]);
  const testRouter = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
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
  goToIndex: vi.fn(),
};

export const dynamicDrawerContextMock = {
  onClose: vi.fn(),
  openWith: vi.fn(),
  goBack: vi.fn(),
  goToIndex: vi.fn(),
};

const makeWrapper =
  (store: MaroniStore, queryClient: QueryClient) =>
  ({ children }: PropsWithChildren) => {
    const dynamicModal = useDynamicModal();
    const dynamicDrawer = useDynamicDrawer();

    const modalOpenWith = dynamicModal.openWith;
    const modalOnClose = dynamicModal.onClose;
    const modalGoBack = dynamicModal.goBack;
    const modalGoToIndex = dynamicModal.goToIndex;
    vi.spyOn(dynamicModal, "openWith").mockImplementation(async (...args) => {
      dynamicModalContextMock.openWith(...args);
      return modalOpenWith(...args);
    });
    vi.spyOn(dynamicModal, "onClose").mockImplementation((...args) => {
      dynamicModalContextMock.onClose(...args);
      return modalOnClose(...args);
    });
    vi.spyOn(dynamicModal, "goBack").mockImplementation(() => {
      dynamicModalContextMock.goBack();
      return modalGoBack();
    });
    vi.spyOn(dynamicModal, "goToIndex").mockImplementation((...args) => {
      dynamicModalContextMock.goToIndex(...args);
      return modalGoToIndex(...args);
    });

    const drawerOpenWith = dynamicDrawer.openWith;
    const drawerOnClose = dynamicDrawer.onClose;
    const drawerGoBack = dynamicDrawer.goBack;
    const drawerGoToIndex = dynamicDrawer.goToIndex;
    vi.spyOn(dynamicDrawer, "openWith").mockImplementation(async (...args) => {
      dynamicDrawerContextMock.openWith(...args);
      return drawerOpenWith(...args);
    });
    vi.spyOn(dynamicDrawer, "onClose").mockImplementation((...args) => {
      dynamicDrawerContextMock.onClose(...args);
      return drawerOnClose(...args);
    });
    vi.spyOn(dynamicDrawer, "goBack").mockImplementation(() => {
      dynamicDrawerContextMock.goBack();
      return drawerGoBack();
    });
    vi.spyOn(dynamicDrawer, "goToIndex").mockImplementation((...args) => {
      dynamicDrawerContextMock.goToIndex(...args);
      return drawerGoToIndex(...args);
    });

    const [testRouter] = useState(() => createTestRouter());

    return (
      <QueryClientProvider client={queryClient}>
        <MaroniStoreProvider store={store}>
          <DynamicModalContext value={dynamicModal}>
            <DynamicDrawerContext value={dynamicDrawer}>
              <TestChildrenContext
                value={
                  <>
                    {children}
                    {dynamicModal.content}
                    {dynamicDrawer.content}
                  </>
                }
              >
                <RouterProvider router={testRouter} />
              </TestChildrenContext>
            </DynamicDrawerContext>
          </DynamicModalContext>
        </MaroniStoreProvider>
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
    store?: MaroniStore | undefined;
    queryClient?: QueryClient | undefined;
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
    store?: MaroniStore | undefined;
    queryClient?: QueryClient | undefined;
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

export const renderInDrawer = async (
  component: ReactElement,
  store?: MaroniStore,
  queryClient?: QueryClient
) => {
  const {
    result,
    store: _store,
    queryClient: _queryClient,
  } = customRenderHook(useDynamicDrawerContext, { store, queryClient });

  await act(() => result.current.openWith(component));

  return {
    store: _store,
    queryClient: _queryClient,
    result,
  };
};

const DummyForm = ({
  defaultValues,
  nextPage,
}: {
  defaultValues: Record<string, unknown>;
  nextPage: ReactElement;
}) => {
  const { openWith } = useDynamicModalContext();
  const draft = useMultiFormStore();
  const form = useAppForm({
    defaultValues: draft.mergeDefaults(defaultValues),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await openWith(nextPage);
    },
  });

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <button type="submit" />
    </form>
  );
};

export const renderInModal = async (
  component: ReactElement,
  store?: MaroniStore,
  allFormValues?: Record<string, unknown>,
  queryClient?: QueryClient
) => {
  const {
    result,
    store: _store,
    queryClient: _queryClient,
  } = customRenderHook(useDynamicModalContext, { store, queryClient });

  if (allFormValues) {
    await act(() =>
      result.current.openWith(
        <DummyForm
          defaultValues={
            (allFormValues["current"] as Record<string, unknown> | undefined) ?? allFormValues
          }
          nextPage={component}
        />
      )
    );
    fireEvent.click(screen.getByRole("button"));
  }

  await act(() => result.current.openWith(component));

  return {
    store: _store,
    queryClient: _queryClient,
    result,
  };
};

export { act, customRenderHook as renderHook, customRender as render, UserEvent };
export const { fireEvent, screen, waitFor, within } = testLib;
export { userEvent } from "@testing-library/user-event";

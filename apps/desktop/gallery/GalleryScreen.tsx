import { DynamicDisclosureProvider, useDynamicModalContext } from "@maroni/components";
import { MaroniStoreProvider } from "@maroni/state";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { StrictMode, useEffect, useRef, useState } from "react";

import { type GalleryEntry, type GalleryFixture, type GalleryState } from "./entry";
import { MaroniTheme } from "../src/providers/MaroniTheme";
import { validateAccountsSearch } from "../src/searchParams";
import { withSideMenu } from "../src/views/withSideMenu";

type ScreenProps = { entry: GalleryEntry; state: GalleryState };

// Opens the state the way the app shows the screen: in the app's own modal, as a page next to
// the side menu, or alone in the window, so the screen gets the frame, focus handling and motion
// it has in the app.
const Opened = ({ entry, state }: ScreenProps) => {
  const { openWith: openModal } = useDynamicModalContext();
  const isOpened = useRef(false);

  useEffect(() => {
    if (isOpened.current || entry.opens !== "modal") {
      return;
    }
    isOpened.current = true;
    void openModal(state.render());
  }, [entry.opens, openModal, state]);

  switch (entry.opens) {
    case "page":
      return withSideMenu(state.render());
    case "screen":
      return state.render();
    case "modal":
      return null;
  }
};

// The app's routes, each empty: the side menu links to them and marks the page's own, and
// nothing navigates away from the screen.
const ROUTES = [
  "/home",
  "/nfts",
  "/operations",
  "/tokens",
  "/address-book",
  "/settings",
  "/help",
  "/batch",
  "/$",
];

const makeRouter = (props: ScreenProps) => {
  const rootRoute = createRootRoute({
    component: () => (
      <DynamicDisclosureProvider>
        <Opened {...props} />
      </DynamicDisclosureProvider>
    ),
    validateSearch: validateAccountsSearch,
  });
  const routes = ROUTES.map(path =>
    createRoute({ getParentRoute: () => rootRoute, path, component: () => null })
  );
  return createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [props.entry.path ?? "/home"] }),
  });
};

/** One state of one screen, inside the providers the desktop app renders its screens in. */
export const GalleryScreen = ({ fixture, ...props }: ScreenProps & { fixture: GalleryFixture }) => {
  const [router] = useState(() => makeRouter(props));
  return (
    <StrictMode>
      <MaroniTheme>
        <MaroniStoreProvider store={fixture.store}>
          <QueryClientProvider client={fixture.queryClient}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </MaroniStoreProvider>
      </MaroniTheme>
    </StrictMode>
  );
};

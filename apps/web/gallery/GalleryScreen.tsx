import {
  DynamicDisclosureProvider,
  useDynamicDrawerContext,
  useDynamicModalContext,
} from "@maroni/components";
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
import { validateWebRootSearch } from "../src/router";

type ScreenProps = { entry: GalleryEntry; state: GalleryState };

// Opens the state the way the app opens the screen: through the app's own modal or drawer, so
// the screen gets the frame, focus handling and motion it has in the app.
const Opened = ({ entry, state }: ScreenProps) => {
  const { openWith: openModal } = useDynamicModalContext();
  const { openWith: openDrawer } = useDynamicDrawerContext();
  const isOpened = useRef(false);

  useEffect(() => {
    if (isOpened.current || entry.opens === "page") {
      return;
    }
    isOpened.current = true;
    const open = entry.opens === "modal" ? openModal : openDrawer;
    void open(state.render());
  }, [entry.opens, openDrawer, openModal, state]);

  return entry.opens === "page" ? state.render() : null;
};

// The routes the app's screens link to, each empty: a screen in the gallery can render links
// and read the location, and nothing navigates away from it.
const makeRouter = (props: ScreenProps) => {
  const rootRoute = createRootRoute({
    component: () => (
      <DynamicDisclosureProvider>
        <Opened {...props} />
      </DynamicDisclosureProvider>
    ),
    validateSearch: validateWebRootSearch,
  });
  const routes = ["/tokens", "/nfts", "/earn", "/activity", "/$"].map(path =>
    createRoute({ getParentRoute: () => rootRoute, path, component: () => null })
  );
  return createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ["/tokens"] }),
  });
};

/** One state of one screen, inside the providers the web app renders its screens in. */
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

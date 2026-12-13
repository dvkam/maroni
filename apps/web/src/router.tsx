import {
  type ErrorComponentProps,
  Navigate,
  type RouterHistory,
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { DynamicDisclosureProvider } from "@maroni/components";
import { lazy } from "react";

import { CommandBus } from "./commands/CommandBus";
import { App } from "./components/App";
import { loadActivity, loadEarn, loadNFTs, loadTokens } from "./routePreloaders";
import { useIsSessionEnding } from "./utils/sessionExpiry";

const Tokens = lazy(loadTokens);
const Activity = lazy(loadActivity);
const Earn = lazy(loadEarn);
const NFTs = lazy(loadNFTs);

export type WebRootSearch = {
  importWalletTab?: number;
};

export const validateWebRootSearch = (search: Record<string, unknown>): WebRootSearch => {
  const raw = search["importWalletTab"];
  if (raw === undefined || raw === null || raw === "") {
    return {};
  }
  const parsed = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return {};
  }
  return { importWalletTab: parsed };
};

const RootLayout = () => {
  // A session that ended takes the wallet, its dialogs and drawers off the screen at once; the
  // lock screen comes with the page load that follows (utils/sessionExpiry.ts).
  const isSessionEnding = useIsSessionEnding();
  if (isSessionEnding) {
    return null;
  }
  return (
    <DynamicDisclosureProvider>
      <CommandBus>
        <App />
      </CommandBus>
    </DynamicDisclosureProvider>
  );
};

const rootRoute = createRootRoute({
  component: RootLayout,
  validateSearch: validateWebRootSearch,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => <Navigate replace to="/tokens" />,
});

const tokensRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tokens",
  component: Tokens,
});

const nftsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/nfts",
  component: NFTs,
});

const earnRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/earn",
  component: Earn,
});

const activityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/activity",
  component: Activity,
});

const catchAllRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$",
  component: () => <Navigate replace to="/tokens" />,
});

export const webRouteTree = rootRoute.addChildren([
  indexRoute,
  tokensRoute,
  nftsRoute,
  earnRoute,
  activityRoute,
  catchAllRoute,
]);

// Re-throw route errors so the outer react-error-boundary renders Maroni's ErrorPage and logs them.
const RethrowRouteError = ({ error }: ErrorComponentProps): never => {
  throw error;
};

export const createWebRouter = (history?: RouterHistory) =>
  createRouter({
    routeTree: webRouteTree,
    history: history ?? createBrowserHistory(),
    defaultPreload: "intent",
    defaultErrorComponent: RethrowRouteError,
  });

export const router = createWebRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

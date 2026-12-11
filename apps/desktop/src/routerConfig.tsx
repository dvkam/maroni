/* istanbul ignore file */
import {
  type ErrorComponentProps,
  Navigate,
  Outlet,
  type RouterHistory,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import {
  DynamicModalContext,
  useAssetSearchShortcut,
  useDynamicModal,
  useDynamicModalContext,
} from "@maroni/components";
import { Spinner } from "@maroni/components/ui";
import { useDataPolling } from "@maroni/data-polling";
import {
  WalletClient,
  useCurrentAccount,
  useGetUserAlerts,
  useImplicitAccounts,
  useResetBeaconConnections,
  useSelectedNetwork,
} from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { Suspense, lazy, useEffect, useLayoutEffect } from "react";

import { CommandBus, useCommandModalPort } from "./commands/CommandBus";
import { useOpenAssetSearch } from "./components/AssetSearch/useOpenAssetSearch";
import { SocialLoginWarningModal } from "./components/SocialLoginWarningModal/SocialLoginWarningModal";
import { parseDesktopSearch, stringifyDesktopSearch, validateAccountsSearch } from "./searchParams";
import { BeaconProvider } from "./utils/beacon/BeaconProvider";
import { persistor } from "./utils/persistor";
import { AddressBookView } from "./views/addressBook/AddressBookView";
import { BatchPage } from "./views/batch/BatchPage";
import { HelpView } from "./views/help/HelpView";
import { HomeView } from "./views/home/HomeView";
import { NFTsView } from "./views/nfts/NftsView";
import { OperationsView } from "./views/operations/OperationsView";
import { SettingsView } from "./views/settings/SettingsView";
import { TokensPage } from "./views/tokens/TokensPage";
import { withSideMenu } from "./views/withSideMenu";
import { WelcomeScreen } from "./WelcomeScreen";

const LoggedInShell = () => {
  useDataPolling();
  const openAssetSearch = useOpenAssetSearch();
  useAssetSearchShortcut(openAssetSearch);
  const modalDisclosure = useDynamicModalContext();
  const currentUser = useCurrentAccount();
  const getUserAlerts = useGetUserAlerts();

  useEffect(() => {
    if (currentUser?.type === "social") {
      const isInformed = getUserAlerts("isSocialLoginWarningShown");

      if (!isInformed) {
        void modalDisclosure.openWith(<SocialLoginWarningModal />, { closeOnEsc: false });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

  return withSideMenu(<Outlet />);
};

const EtherlinkAccounts = lazy(() => import("@maroni/components/etherlink"));

const LoggedInLayout = () => {
  const network = useSelectedNetwork();
  const isLoggedIn = useImplicitAccounts().length > 0;
  const modal = useDynamicModal();
  const readOnly = isEtherlinkMichelson(network);
  useLayoutEffect(() => {
    if (readOnly && modal.isOpen) {
      modal.onClose();
    }
  }, [modal, readOnly]);
  useCommandModalPort(modal.openWith, modal.activeModalId);

  if (!isLoggedIn) {
    return <Navigate replace to="/welcome" />;
  }
  return (
    <DynamicModalContext value={modal}>
      <BeaconProvider>
        {readOnly ? (
          <Suspense fallback=<Spinner />>
            <EtherlinkAccounts network={network} />
          </Suspense>
        ) : (
          <LoggedInShell />
        )}
        {modal.content}
      </BeaconProvider>
    </DynamicModalContext>
  );
};

const LoggedOutShell = () => {
  const resetBeaconConnections = useResetBeaconConnections();

  useEffect(() => {
    WalletClient.destroy()
      .then(resetBeaconConnections)
      .catch(() => {});
  }, [resetBeaconConnections]);

  useEffect(() => {
    if (localStorage.getItem("migration_to_2_3_5_completed")) {
      return;
    }

    const getBackupData = async () => {
      const backupData = await window.electronAPI.getBackupData();

      if (!backupData) {
        localStorage.setItem("migration_to_2_3_5_completed", "true");
        return;
      }

      persistor.pause();

      await persistor.flush();
      localStorage.clear();

      localStorage.setItem("migration_to_2_3_5_completed", "true");
      localStorage.setItem("persist:accounts", JSON.stringify(backupData["persist:accounts"]));
      localStorage.setItem("persist:root", JSON.stringify(backupData["persist:root"]));

      persistor.persist();

      window.location.reload();
    };

    getBackupData().catch(() => {});
  }, []);

  return <WelcomeScreen />;
};

const LoggedOutLayout = () => {
  const isLoggedIn = useImplicitAccounts().length > 0;
  if (isLoggedIn) {
    return <Navigate replace to="/home" />;
  }
  return <LoggedOutShell />;
};

const DefaultRedirect = () => {
  const isLoggedIn = useImplicitAccounts().length > 0;
  return <Navigate replace to={isLoggedIn ? "/home" : "/welcome"} />;
};

const RootLayout = () => (
  <CommandBus>
    <Outlet />
  </CommandBus>
);

const rootRoute = createRootRoute({
  component: RootLayout,
  validateSearch: validateAccountsSearch,
});

const loggedInLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "_loggedIn",
  component: LoggedInLayout,
});

const homeRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/home",
  component: HomeView,
});

const homeNftRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/home/$ownerPkh/$nftId",
  component: HomeView,
});

const nftsRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/nfts",
  component: NFTsView,
});

const operationsRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/operations",
  component: OperationsView,
});

const tokensRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/tokens",
  component: TokensPage,
});

const addressBookRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/address-book",
  component: AddressBookView,
});

const settingsRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/settings",
  component: SettingsView,
});

const helpRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/help",
  component: HelpView,
});

const batchRoute = createRoute({
  getParentRoute: () => loggedInLayoutRoute,
  path: "/batch",
  component: BatchPage,
});

const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/welcome",
  component: LoggedOutLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: DefaultRedirect,
});

const catchAllRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$",
  component: DefaultRedirect,
});

export const desktopRouteTree = rootRoute.addChildren([
  loggedInLayoutRoute.addChildren([
    homeRoute,
    homeNftRoute,
    nftsRoute,
    operationsRoute,
    tokensRoute,
    addressBookRoute,
    settingsRoute,
    helpRoute,
    batchRoute,
  ]),
  welcomeRoute,
  indexRoute,
  catchAllRoute,
]);

// Re-throw route errors so the outer react-error-boundary renders Maroni's ErrorPage and logs them.
const RethrowRouteError = ({ error }: ErrorComponentProps): never => {
  throw error;
};

// Hash history is required for electron prod build:
// https://stackoverflow.com/a/75648956/6797267
export const createDesktopRouter = (history?: RouterHistory) =>
  createRouter({
    routeTree: desktopRouteTree,
    history: history ?? createHashHistory(),
    defaultPreload: "intent",
    parseSearch: parseDesktopSearch,
    stringifySearch: stringifyDesktopSearch,
    defaultErrorComponent: RethrowRouteError,
  });

export const router = createDesktopRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

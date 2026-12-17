import { Box, Grid, GridItem } from "@maroni/components/ui";
import {
  useAccountSavePending,
  useAssetSearchShortcut,
  useDynamicModalContext,
} from "@maroni/components";
import { useDataPolling, usePrefetchOperations } from "@maroni/data-polling";
import {
  accountsActions,
  useAppDispatch,
  useCurrentAccount,
  useGetUserAlerts,
} from "@maroni/state";
import { useEffect } from "react";

import { useOpenAssetSearch } from "./components/AssetSearch/useOpenAssetSearch";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Main } from "./components/Main";
import { Navbar } from "./components/Navbar";
import { OfflineBanner } from "./components/OfflineBanner";
import { useIsAccountVerified } from "./components/Onboarding/VerificationFlow";
import { SecurityWarningModal } from "./components/SecurityWarningModal";
import { Sidebar } from "./components/Sidebar";
import { SocialLoginWarningModal } from "./components/SocialLoginWarningModal/SocialLoginWarningModal";

export const Layout = () => {
  useDataPolling();
  const { openWith } = useDynamicModalContext();
  const currentUser = useCurrentAccount();
  const accountSavePending = useAccountSavePending();
  const isVerified = useIsAccountVerified();
  const getUserAlerts = useGetUserAlerts();
  const dispatch = useAppDispatch();
  const prefetchOperations = usePrefetchOperations();
  const openAssetSearch = useOpenAssetSearch();
  useAssetSearchShortcut(openAssetSearch);

  useEffect(() => {
    if (!currentUser || import.meta.env.MODE === "test") {
      return;
    }

    // Tab views are not preloaded here: the tabs preload their route on hover/focus/touch
    // (routePreloaders + the router's "intent" preloading), so nobody downloads views they never open.
    const warmRoutes = () => {
      if (isVerified) {
        prefetchOperations([currentUser]);
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(warmRoutes, { timeout: 1500 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timer = setTimeout(warmRoutes, 150);
    return () => clearTimeout(timer);
  }, [currentUser, isVerified, prefetchOperations]);

  useEffect(() => {
    if (accountSavePending) {
      return;
    }
    const CLOSING_DELAY = 300;

    const warnings = [
      {
        key: "isSocialLoginWarningShown",
        component: <SocialLoginWarningModal />,
        options: { closeOnEsc: false },
        isEnabled: () => currentUser?.type === "social",
      },
      {
        key: "isExtensionsWarningShown",
        component: <SecurityWarningModal />,
        options: { closeOnEsc: false, size: "xl" },
        isEnabled: () => true,
      },
    ] as const;

    const warningsToShow = warnings.filter(warning => {
      const isInformed = getUserAlerts(warning.key);
      return !isInformed && warning.isEnabled();
    });

    // Once the layout unmounts or the user changes, no further warning is opened. A pending delay
    // is cleared, and a warning that is open when that happens ends the sequence when it closes.
    let isCancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const showWarnings = async () => {
      for (const warning of warningsToShow) {
        await new Promise(
          resolve =>
            void openWith(warning.component, {
              ...warning.options,
              onClose: () => {
                dispatch(accountsActions.setAlerts({ key: warning.key, value: true }));
                resolve(true);
              },
            })
        );
        if (isCancelled) {
          return;
        }

        // Setting a delay to ensure the modal is properly closed before the next one is opened
        await new Promise(resolve => {
          timer = setTimeout(resolve, CLOSING_DELAY);
        });
      }
    };

    if (warningsToShow.length > 0) {
      // Immediate opening of the first modal causes freezes
      timer = setTimeout(() => void showWarnings(), 500);
    }

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, accountSavePending]);

  return (
    <Box width="100%" maxWidth="100%">
      <Box paddingTop={{ base: "54px", md: 0 }}>
        <OfflineBanner />
      </Box>
      <Grid
        justifyContent="center"
        gridGap={{ md: "20px", base: "12px" }}
        gridTemplateRows={{ base: "auto auto 1fr auto", md: "auto auto 1fr auto" }}
        gridTemplateColumns={{ base: "minmax(0, 1fr)", md: "340px minmax(0, 1060px)" }}
        gridTemplateAreas={{
          base: '"header" "sidebar" "main" "footer" "nav"',
          md: '"header header" "sidebar nav" "sidebar main" "footer main"',
        }}
        width="100%"
        maxWidth="100%"
        // From md the window holds the whole layout and the main area scrolls; on a phone the page
        // grows with its content and scrolls as one.
        height={{ md: "var(--maroni-viewport-height)" }}
        minHeight={{ base: "var(--maroni-viewport-height)" }}
        padding={{ md: "20px 46px 0", base: "0" }}
        data-testid="signed-in-layout"
      >
        <GridItem
          position={{ base: "fixed", md: "static" }}
          zIndex={{ base: 2 }}
          top={{ base: 0 }}
          left={{ base: 0 }}
          gridArea="header"
          width={{ base: "100%" }}
          maxWidth="100%"
          minWidth={0}
          borderRadius={{ base: 0 }}
        >
          <Header />
        </GridItem>
        <GridItem
          position={{ base: "sticky" }}
          zIndex={{ base: 2 }}
          bottom={{ base: 0 }}
          gridArea="nav"
          maxWidth="100%"
          minWidth={0}
        >
          <Navbar />
        </GridItem>
        <GridItem
          gridArea="main"
          maxWidth="100%"
          minWidth={0}
          paddingX={{
            base: "12px",
            md: "0",
          }}
        >
          <Main />
        </GridItem>
        <GridItem
          gridArea="sidebar"
          maxWidth="100%"
          minWidth={0}
          paddingX={{
            base: "12px",
            md: "0",
          }}
        >
          <Sidebar />
        </GridItem>
        <GridItem
          gridArea="footer"
          maxWidth="100%"
          minWidth={0}
          marginTop={{ base: "20px" }}
          marginBottom={{ base: "20px", md: "46px" }}
        >
          <Footer />
        </GridItem>
      </Grid>
    </Box>
  );
};

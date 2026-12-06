import { useDataPolling, usePrefetchOperations } from "@umami/data-polling";
import { useCurrentAccount } from "@umami/state";
import { useEffect } from "react";

import { Home as HomeScreen } from "../../../screens/Home";

export default function Home() {
  useDataPolling();
  const currentAccount = useCurrentAccount();
  const prefetchOperations = usePrefetchOperations();

  useEffect(() => {
    if (!currentAccount) {
      return;
    }
    const timer = setTimeout(() => {
      prefetchOperations([currentAccount]);
    }, 150);
    return () => clearTimeout(timer);
  }, [currentAccount, prefetchOperations]);

  return <HomeScreen />;
}

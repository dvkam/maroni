import { useDynamicDrawerContext, useDynamicModalContext } from "@maroni/components";
import { Spinner } from "@maroni/components/ui";
import { useHandleSession, useSelectedNetwork } from "@maroni/state";
import { type EtherlinkMichelsonNetwork, isEtherlinkMichelson } from "@maroni/tezos";
import { Suspense, lazy, useLayoutEffect } from "react";

import { Layout } from "../../Layout";
import { SessionLogin } from "../../views/SessionLogin/SessionLogin";
import { Welcome } from "../../views/Welcome";
import { BeaconProvider } from "../beacon";
import { WalletConnectProvider } from "../WalletConnect/WalletConnectProvider";

const EtherlinkAccounts = lazy(() => import("@maroni/components/etherlink"));

const EtherlinkLayout = ({ network }: { network: EtherlinkMichelsonNetwork }) => {
  const modal = useDynamicModalContext();
  const drawer = useDynamicDrawerContext();
  useLayoutEffect(() => {
    if (modal.isOpen) {
      modal.onClose();
    }
    if (drawer.isOpen) {
      drawer.onClose();
    }
  }, [drawer, modal]);

  return (
    <Suspense fallback=<Spinner />>
      <EtherlinkAccounts network={network} />
    </Suspense>
  );
};

export const App = () => {
  const { isSessionActive, isOnboarded } = useHandleSession();
  const network = useSelectedNetwork();

  if (!isSessionActive) {
    if (isOnboarded()) {
      return <SessionLogin />;
    }
    return <Welcome />;
  } else if (isEtherlinkMichelson(network)) {
    return <EtherlinkLayout network={network} />;
  } else {
    return (
      <BeaconProvider>
        <WalletConnectProvider>
          <Layout />
        </WalletConnectProvider>
      </BeaconProvider>
    );
  }
};

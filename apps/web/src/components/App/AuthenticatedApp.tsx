import { useDynamicDrawerContext, useDynamicModalContext } from "@maroni/components";
import { Spinner } from "@maroni/components/ui";
import { useSelectedNetwork } from "@maroni/state";
import { type EtherlinkMichelsonNetwork, isEtherlinkMichelson } from "@maroni/tezos";
import { Suspense, lazy, useLayoutEffect } from "react";

import { useCommandWalletDialogs } from "../../commands/useCommandWalletDialogs";
import { Layout } from "../../Layout";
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

export const AuthenticatedApp = () => {
  const network = useSelectedNetwork();
  useCommandWalletDialogs();

  return (
    <BeaconProvider>
      <WalletConnectProvider>
        {isEtherlinkMichelson(network) ? <EtherlinkLayout network={network} /> : <Layout />}
      </WalletConnectProvider>
    </BeaconProvider>
  );
};

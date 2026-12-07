import { Layout } from "../../Layout";
import { BeaconProvider } from "../beacon";
import { WalletConnectProvider } from "../WalletConnect/WalletConnectProvider";

export const AuthenticatedApp = () => (
  <BeaconProvider>
    <WalletConnectProvider>
      <Layout />
    </WalletConnectProvider>
  </BeaconProvider>
);

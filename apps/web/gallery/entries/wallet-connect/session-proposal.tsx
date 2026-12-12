import { type NetworkType } from "@ecadlabs/beacon-wallet";
import { type WalletKitTypes } from "@reown/walletkit";

import { SessionProposalModal } from "../../../src/components/WalletConnect/SessionProposalModal";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- WalletConnect's chain id, as the provider passes it
const network = "tezos:mainnet" as NetworkType;

// A dApp asking to connect over WalletConnect for operations and messages on mainnet, as the
// provider hands the request to the modal.
const proposal: WalletKitTypes.SessionProposal = {
  id: 1,
  verifyContext: {
    verified: { origin: "https://market.example", validation: "VALID", verifyUrl: "" },
  },
  params: {
    id: 1,
    expiryTimestamp: 0,
    relays: [],
    pairingTopic: "pairing",
    proposer: {
      publicKey: "key",
      metadata: { name: "Market", description: "", url: "https://market.example", icons: [] },
    },
    requiredNamespaces: {
      tezos: { chains: [network], methods: ["tezos_getAccounts", "tezos_send"], events: [] },
    },
    optionalNamespaces: {},
  },
};

// The connection request, before an account is chosen: Approve waits for one.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    default: {
      texts: ["Requested permissions", "Reject", "Approve"],
      setup: addFixtureWallet,
      render: () => <SessionProposalModal network={network} proposal={proposal} />,
    },
  },
});

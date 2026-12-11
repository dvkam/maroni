import { type NetworkType } from "@ecadlabs/beacon-wallet";
import { type WalletKitTypes } from "@reown/walletkit";
import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccounts, makeStore } from "@maroni/state";
import { type ProposalTypes } from "@walletconnect/types";

import { SessionProposalModal } from "./SessionProposalModal";
import { renderInModal, screen } from "../../testUtils";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- WalletConnect's chain id, as the provider passes it
const network = "tezos:mainnet" as NetworkType;

const proposal = (
  namespaces: Pick<ProposalTypes.Struct, "requiredNamespaces" | "optionalNamespaces">
): WalletKitTypes.SessionProposal => ({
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
    ...namespaces,
  },
});

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccounts(store, [mockMnemonicAccount(1)]);
});

describe("<SessionProposalModal />", () => {
  it.each([
    [["tezos_getAccounts", "tezos_sign", "tezos_send"], "approve operations and sign messages"],
    [["tezos_send"], "approve operations"],
    [["tezos_getAccounts", "tezos_sign"], "sign messages"],
  ])("states what approving a request for %j allows", async (methods, phrase) => {
    await renderInModal(
      <SessionProposalModal
        network={network}
        proposal={proposal({
          requiredNamespaces: { tezos: { chains: [network], methods, events: [] } },
          optionalNamespaces: {},
        })}
      />,
      store
    );

    expect(screen.getByTestId("requested-scopes")).toHaveTextContent(
      `Market will be able to ask you to ${phrase}.`
    );
    expect(screen.queryByTestId("unsupported-scopes")).not.toBeInTheDocument();
  });

  it("says that an unsupported optional method is left out", async () => {
    await renderInModal(
      <SessionProposalModal
        network={network}
        proposal={proposal({
          requiredNamespaces: { tezos: { chains: [network], methods: ["tezos_sign"], events: [] } },
          optionalNamespaces: { tezos: { methods: ["tezos_signExpression"], events: [] } },
        })}
      />,
      store
    );

    expect(screen.getByTestId("requested-scopes")).toHaveTextContent(
      "Market will be able to ask you to sign messages."
    );
    expect(screen.getByTestId("unsupported-scopes")).toHaveTextContent(
      "It also asks for tezos_signExpression, which Maroni doesn't support and leaves out of the connection."
    );
  });
});

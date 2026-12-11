import {
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { makeStore, networksActions } from "@maroni/state";
import { EtherlinkMichelsonNetworks, MAINNET, SHADOWNET } from "@maroni/tezos";

import { SignPageHeader, subTitle } from "./SignPageHeader";
import { renderInModal, screen } from "../../testUtils";

describe("<SignPageHeader />", () => {
  describe("goBack", () => {
    it("is hidden if goBack is not provided", async () => {
      await renderInModal(<SignPageHeader network={MAINNET} />);
      expect(screen.queryByTestId("go-back-button")).not.toBeInTheDocument();
    });
  });

  describe("network", () => {
    const customNetwork = { ...SHADOWNET, name: "Local node" };

    it("names the network of the operation, not the selected one", async () => {
      const store = makeStore();
      store.dispatch(networksActions.upsertNetwork(customNetwork));
      store.dispatch(networksActions.setCurrent(customNetwork));

      await renderInModal(<SignPageHeader network={MAINNET} />, store);

      expect(screen.getByRole("heading", { name: "Network:" })).toBeVisible();
      expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Mainnet$/);
    });

    it.each([
      { network: SHADOWNET, name: "Shadownet" },
      { network: customNetwork, name: "Local node" },
      { network: { ...SHADOWNET, name: "my net" }, name: "my net" },
      { network: EtherlinkMichelsonNetworks[0]!, name: "Etherlink Michelson Mainnet" },
    ])("names $network.name as $name", async ({ network, name }) => {
      await renderInModal(<SignPageHeader network={network} />);

      expect(screen.getByTestId("sign-network")).toHaveTextContent(
        new RegExp(`^Network:\\s*${name}$`)
      );
    });

    it("names no network for a message, which is not sent to one", async () => {
      await renderInModal(<SignPageHeader isOffChainSign title="Sign payload request" />);

      expect(screen.getByTestId("sign-page-header")).toHaveTextContent("Sign payload request");
      expect(screen.queryByTestId("sign-network")).not.toBeInTheDocument();
    });
  });
});

test.each([
  { account: mockLedgerAccount(0), result: undefined },
  { account: mockSocialAccount(0), result: undefined },
  { account: mockMnemonicAccount(0), result: "Enter your password to confirm this transaction." },
  { account: mockSecretKeyAccount(0), result: "Enter your password to confirm this transaction." },
])("subTitle for $account.type", ({ account, result }) => {
  expect(subTitle(account)).toEqual(result);
});

import { Modal } from "@maroni/components/ui";
import {
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";

import { makeStore, networksActions } from "@maroni/state";
import { EtherlinkMichelsonNetworks, MAINNET, type Network, SHADOWNET } from "@maroni/tezos";

import { SignPageHeader, headerText, subTitle } from "./SignPageHeader";
import { render, screen } from "../../mocks/testUtils";

const fixture = (props: Parameters<typeof SignPageHeader>[0]) => (
  <Modal isOpen={true} onClose={() => {}}>
    <SignPageHeader {...props} />
  </Modal>
);

const headerFor = (network: Network) =>
  fixture({ mode: "single", network, operationsType: "implicit", signer: mockMnemonicAccount(0) });

describe("<SignPageHeader />", () => {
  describe("goBack", () => {
    it("is hidden if goBack is not provided", () => {
      render(headerFor(MAINNET));
      expect(screen.queryByTestId("go-back-button")).not.toBeInTheDocument();
    });
  });

  describe("network", () => {
    const customNetwork = { ...SHADOWNET, name: "Local node" };

    it("names the network of the operation, not the selected one", () => {
      const store = makeStore();
      store.dispatch(networksActions.upsertNetwork(customNetwork));
      store.dispatch(networksActions.setCurrent(customNetwork));

      render(headerFor(MAINNET), { store });

      expect(screen.getByRole("heading", { name: "Network:" })).toBeVisible();
      expect(screen.getByTestId("sign-network")).toHaveTextContent(/^Network:\s*Mainnet$/);
    });

    it.each([
      { network: SHADOWNET, name: "Shadownet" },
      { network: customNetwork, name: "Local node" },
      { network: { ...SHADOWNET, name: "my net" }, name: "my net" },
      { network: EtherlinkMichelsonNetworks[0]!, name: "Etherlink Michelson Mainnet" },
    ])("names $network.name as $name", ({ network, name }) => {
      render(headerFor(network));

      expect(screen.getByTestId("sign-network")).toHaveTextContent(
        new RegExp(`^Network:\\s*${name}$`)
      );
    });
  });
});

describe("headerText", () => {
  describe("single operation", () => {
    test("from implicit", () => {
      expect(headerText("implicit", "single")).toBe("Confirm Transaction");
    });

    test("from multisig", () => {
      expect(headerText("proposal", "single")).toBe("Propose Transaction");
    });
  });

  describe("batch operation", () => {
    test("from implicit", () => {
      expect(headerText("implicit", "batch")).toBe("Submit Batch");
    });

    test("from multisig", () => {
      expect(headerText("proposal", "batch")).toBe("Propose Batch");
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

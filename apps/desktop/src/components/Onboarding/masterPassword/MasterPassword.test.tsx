import { mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore } from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { MasterPassword } from "./MasterPassword";
import { render, screen } from "../../../mocks/testUtils";

const onClose = vi.fn(() => {});

const account = mockMnemonicAccount(0);

const fixture = () => {
  const account = {
    type: "mnemonic" as const,
    mnemonic: mnemonic1,
    label: "Some Account",
    derivationPathTemplate: "any",
  };
  return <MasterPassword account={account} onClose={onClose} />;
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<MasterPassword />", () => {
  test("Display set password", () => {
    render(fixture(), { store });

    expect(screen.getByTestId("confirmation")).toBeInTheDocument();
  });

  test("Display enter password", () => {
    addTestAccount(store, account);
    render(fixture(), { store });

    expect(screen.getByTestId("confirmation")).toBeInTheDocument();
  });
});

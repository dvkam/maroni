import { type AddressKind } from "@maroni/components";
import {
  mockLedgerAccount,
  mockMnemonicAccount,
  mockSecretKeyAccount,
  mockSocialAccount,
} from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore } from "@maroni/state";
import { mockContractAddress } from "@maroni/tezos";

import { LeftIcon } from "./LeftIcon";
import { render, screen } from "../../testUtils";

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<LeftIcon />", () => {
  it.each(["multisig", "fa1.2", "fa2", "baker", "contact"] as const)(
    "renders %s left icon",
    type => {
      render(
        <LeftIcon
          addressKind={
            {
              type,
              pkh: mockContractAddress(0).pkh,
              label: "label",
            } as AddressKind
          }
        />
      );

      expect(screen.getByTestId(`${type}-icon`)).toBeVisible();
    }
  );

  it.each(["ledger", "social", "secret_key", "mnemonic", "unknown"])(
    "returns null for %s when the account is not in the wallet",
    type => {
      render(
        <LeftIcon
          addressKind={
            {
              type,
              pkh: mockContractAddress(0).pkh,
              label: "label",
            } as AddressKind
          }
        />
      );

      expect(screen.queryByTestId(/-icon$/)).not.toBeInTheDocument();
    }
  );

  it("shows a social account's avatar with its provider badge, named in words", () => {
    const account = {
      ...mockSocialAccount(0, "Main", "reddit"),
      signInIdentity: "dana_makes",
    };
    addTestAccount(store, account);

    render(<LeftIcon addressKind={{ type: "social", pkh: account.address.pkh, label: "Main" }} />, {
      store,
    });

    expect(screen.getByRole("img", { name: "Reddit · dana_makes" })).toBeVisible();
    expect(screen.getByTestId("provider-badge")).toBeInTheDocument();
  });

  it.each([
    ["mnemonic", mockMnemonicAccount(0), "Seed phrase · Account 1"],
    ["ledger", mockLedgerAccount(0), "Ledger · Account 1"],
    ["secret_key", mockSecretKeyAccount(0), "Secret key"],
  ] as const)("shows a %s account's avatar without a badge", (type, account, name) => {
    addTestAccount(store, account);

    render(<LeftIcon addressKind={{ type, pkh: account.address.pkh, label: account.label }} />, {
      store,
    });

    expect(screen.getByRole("img", { name })).toBeVisible();
    expect(screen.queryByTestId("provider-badge")).not.toBeInTheDocument();
  });
});

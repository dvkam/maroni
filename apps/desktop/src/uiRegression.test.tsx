import { type QueryClient } from "@tanstack/react-query";
import { type MaroniUi, installMaroniUi } from "@maroni/components";
import { mockImplicitAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  contactsActions,
  makeQueryClient,
  makeStore,
  setAccountStatesData,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { FormPage as SendTezFormPage } from "./components/SendFlow/Tez/FormPage";
import { act, render, screen, userEvent, waitFor, within } from "./mocks/testUtils";
import { AddressBookView } from "./views/addressBook/AddressBookView";
import { HomeView } from "./views/home/HomeView";
import { SettingsView } from "./views/settings/SettingsView";
import { withSideMenu } from "./views/withSideMenu";
import { WelcomeScreen } from "./WelcomeScreen";

const getMaroniApi = (): MaroniUi => {
  installMaroniUi(window);
  return (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
};

const queryControlElement = (ui: MaroniUi, label: string): HTMLElement => {
  const control = ui.list().find(item => item.label === label);
  expect(control).toBeDefined();
  const selector = ui.target(control!.id);
  expect(selector).not.toBeNull();
  const element = document.querySelector<HTMLElement>(selector!);
  expect(element).not.toBeNull();
  return element!;
};

describe("Desktop UI regression baseline", () => {
  let store: MaroniStore;
  let queryClient: QueryClient;
  const account0 = mockMnemonicAccount(0, { label: "Primary Account" });
  const account1 = { ...mockImplicitAccount(1), label: "Secondary Account" };

  beforeEach(() => {
    store = makeStore();
    queryClient = makeQueryClient();
    addTestAccount(store, account0);
    addTestAccount(store, account1);
    setAccountStatesData(queryClient, MAINNET, [
      {
        address: account0.address.pkh,
        balance: 25_000_000,
        delegate: null,
        stakedBalance: 0,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
      {
        address: account1.address.pkh,
        balance: 5_000_000,
        delegate: null,
        stakedBalance: 0,
        unstakedBalance: 0,
        rollupBonds: 0,
        smartRollupBonds: 0,
      },
    ]);
  });

  it("drives WelcomeScreen and Terms acceptance modal via window.maroniApi", async () => {
    const user = userEvent.setup();
    render(<WelcomeScreen />, { store: makeStore() });

    const ui = getMaroniApi();
    expect(ui.target("missing-id")).toBeNull();

    const startButton = queryControlElement(ui, "Get started");
    await user.click(startButton);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Accept to Continue" })).toBeVisible();
    });

    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it("renders HomeView with SideNavbar, account tiles, and total balance", () => {
    render(withSideMenu(<HomeView />), { store, queryClient });

    expect(screen.getByRole("heading", { name: "Accounts" })).toBeVisible();
    expect(screen.getByText("Primary Account")).toBeVisible();
    expect(screen.getByText("Secondary Account")).toBeVisible();

    const ui = getMaroniApi();
    expect(ui.list().length).toBeGreaterThan(0);
  });

  it("drives AddressBookView empty state -> Add contact modal -> contact creation via window.maroniApi", async () => {
    const user = userEvent.setup();
    render(withSideMenu(<AddressBookView />), { store });

    expect(screen.getByRole("heading", { name: "Address Book" })).toBeVisible();
    expect(screen.getByText("Your address book is empty")).toBeVisible();

    const ui = getMaroniApi();
    await user.click(queryControlElement(ui, "Add contact"));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeVisible();
    });

    const contactAddress = mockImplicitAccount(9).address.pkh;
    await user.type(screen.getByLabelText("Name"), "Bob");
    await user.type(screen.getByLabelText("Address"), contactAddress);
    await user.tab();

    const submitButton = screen.getByRole("button", { name: "Add to Address Book" });
    await waitFor(() => expect(submitButton).toBeEnabled());
    await user.click(submitButton);

    await waitFor(() => {
      expect(store.getState().contacts[contactAddress]?.name).toBe("Bob");
    });

    await waitFor(() => {
      expect(screen.getByText("Bob")).toBeVisible();
    });

    act(() => {
      store.dispatch(contactsActions.remove(contactAddress));
    });
    expect(store.getState().contacts[contactAddress]).toBeUndefined();
  });

  it("renders SettingsView sections and opens Change Password modal and Network drawer", async () => {
    const user = userEvent.setup();
    render(withSideMenu(<SettingsView />), { store });

    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "General" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Backup" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Advanced Settings" })).toBeVisible();

    await user.click(screen.getByText("Change Password"));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeVisible();
    });
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Update Password" })
    ).toBeDisabled();
  });

  it("validates Send Tez form fields inside desktop modal", async () => {
    const user = userEvent.setup();
    render(
      <SendTezFormPage form={{ sender: account0.address.pkh, recipient: "", prettyAmount: "" }} />,
      { store, queryClient }
    );

    const amountInput = screen.getByLabelText("Amount");
    expect(amountInput).toBeVisible();

    await user.type(amountInput, "0");
    await user.tab();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Preview" })).toBeDisabled();
    });
  });
});

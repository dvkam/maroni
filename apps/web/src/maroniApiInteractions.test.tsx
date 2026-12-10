import { type MaroniUi, installMaroniUi } from "@maroni/components";
import { mockImplicitContact, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, accountsActions, addTestAccount, makeStore } from "@maroni/state";
import { mockFileInput } from "@maroni/test-utils";
import { parseImplicitPkh } from "@maroni/tezos";
import { FormProvider, useForm } from "react-hook-form";

import { AddressAutocomplete } from "./components/AddressAutocomplete";
import { AddressPill } from "./components/AddressPill/AddressPill";
import { Header } from "./components/Header";
import { DrawerContentWrapper } from "./components/Menu/DrawerContentWrapper";
import { ImportBackupTab } from "./components/Onboarding/ImportWallet/ImportBackupTab";
import { act, render, renderInDrawer, screen, waitFor } from "./testUtils";

const getApi = (): MaroniUi => {
  installMaroniUi(window);
  return (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
};

/** Every interaction in this file goes through `window.maroniApi` and nothing else. */
const drive = <T,>(interaction: (api: MaroniUi) => T): T => {
  let result: T | undefined;
  act(() => {
    result = interaction(getApi());
  });
  return result!;
};

const idOf = (label: string, role?: string): string => {
  const matches = getApi()
    .list()
    .filter(control => control.label === label && (role === undefined || control.role === role));
  expect(matches.map(control => `${control.role} "${control.label}"`)).toHaveLength(1);
  return matches[0]!.id;
};

const contact = mockImplicitContact(1);
let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("web interactions that maroniApi could not drive before", () => {
  it("chooses a backup in the hidden file input and continues to the password step", async () => {
    mockFileInput();
    const backup = {
      "persist:accounts": JSON.stringify({
        defaultAccount:
          '{"type":"mnemonic","curve":"ed25519","pk":"********","address":{"type":"implicit","pkh":"pkh"},"derivationPath":"44\'/1729\'/0\'/0\'","derivationPathTemplate":"44\'/1729\'/?\'/0\'","seedFingerPrint":"seedFingerPrint","label":"label","isVerified":false}',
      }),
    };
    render(<ImportBackupTab />, { store });
    expect(
      getApi()
        .list()
        .find(control => control.label === "Next")?.enabled
    ).toBe(false);

    expect(
      drive(api =>
        api.setFiles(idOf("", "file"), [
          { name: "backup.json", content: JSON.stringify(backup), type: "application/json" },
        ])
      )
    ).toBe(true);

    expect(await screen.findByText("Upload complete")).toBeVisible();
    drive(api => api.invoke(idOf("Next")));
    expect(await screen.findByText("Confirm password")).toBeVisible();
  });

  it("hovers the address pill, then resets it by leaving or by pressing outside", () => {
    render(<AddressPill address={parseImplicitPkh(contact.pkh)} />, { store });
    const pill = screen.getByTestId("address-pill");
    const idle = pill.style.background;

    drive(api => api.hover(idOf("Address actions")));
    expect(pill.style.background).not.toBe(idle);
    drive(api => api.hover(idOf("Address actions"), false));
    expect(pill.style.background).toBe(idle);

    drive(api => api.hover(idOf("Address actions")));
    expect(pill.style.background).not.toBe(idle);
    drive(api => api.press());
    expect(pill.style.background).toBe(idle);
  });

  const Destination = () => {
    const form = useForm<{ destination: string }>({ defaultValues: { destination: "" } });
    return (
      <FormProvider {...form}>
        <AddressAutocomplete
          allowUnknown
          contacts={[mockImplicitContact(0), contact]}
          inputName="destination"
          label="To"
        />
      </FormProvider>
    );
  };

  it("picks a suggested contact, which listens for mouse down only", () => {
    render(<Destination />, { store });
    drive(api => api.invoke(idOf("destination")));
    drive(api => api.invoke(idOf(contact.name)));
    expect(screen.getByTestId("real-address-input-destination")).toHaveValue("");

    expect(drive(api => api.press(idOf(contact.name)))).toBe(true);

    expect(screen.getByTestId("real-address-input-destination")).toHaveValue(contact.pkh);
  });

  it("scrolls the menu drawer, which tucks its header away on the way down", async () => {
    await renderInDrawer(
      <DrawerContentWrapper title="Address book">Contacts</DrawerContentWrapper>,
      store
    );
    const header = screen.getByRole("heading", { name: "Address book" }).parentElement!;
    const shown = header.style.transform;

    expect(drive(api => api.scroll(idOf("Drawer content"), 120))).toBe(true);
    expect(header.style.transform).not.toBe(shown);

    drive(api => api.scroll(idOf("Drawer content"), 0));
    expect(header.style.transform).toBe(shown);
  });

  it("scrolls the page, which reveals the account in the header", async () => {
    // jsdom lays nothing out, so this observer stands in for the browser's: the account tile
    // counts as in view while the page is scrolled less than 100px.
    let top = 0;
    vi.spyOn(window, "scrollTo").mockImplementation((_x?: number | ScrollToOptions, y?: number) => {
      top = y ?? 0;
    });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
        private readonly report = () => this.callback([{ isIntersecting: top < 100 }]);
        observe() {
          document.addEventListener("scroll", this.report);
          this.report();
        }
        unobserve() {
          document.removeEventListener("scroll", this.report);
        }
      }
    );
    const account = mockMnemonicAccount(0);
    addTestAccount(store, account);
    store.dispatch(accountsActions.setCurrent(account.address.pkh));
    render(
      <>
        <div id="account-tile" />
        <Header />
      </>,
      { store }
    );
    const labels = () =>
      getApi()
        .list()
        .map(control => control.label);
    expect(labels()).not.toContain("Account Selector");

    expect(drive(api => api.scroll(null, 600))).toBe(true);
    await waitFor(() => expect(labels()).toContain("Account Selector"));

    drive(api => api.scroll(null, 0));
    await waitFor(() => expect(labels()).not.toContain("Account Selector"));
  });
});

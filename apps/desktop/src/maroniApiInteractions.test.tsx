import { type MaroniUi, installMaroniUi, useAppForm } from "@maroni/components";
import { mockImplicitContact, mockLedgerAccount, mockMnemonicAccount } from "@maroni/core";
import { type MaroniStore, VERSION, addTestAccounts, makeStore } from "@maroni/state";
import { mockFileInput } from "@maroni/test-utils";
import { parseImplicitPkh } from "@maroni/tezos";
import { getCombinedOperations, getRelatedTokenTransfers } from "@maroni/tzkt";

import { AddressAutocomplete } from "./components/AddressAutocomplete";
import { AddressPill } from "./components/AddressPill/AddressPill";
import { CSVFileUploadForm } from "./components/CSVFileUploader/CSVFileUploadForm";
import { RestoreBackupFile } from "./components/Onboarding/restoreBackupFile/RestoreBackupFile";
import { act, render, screen, waitFor } from "./mocks/testUtils";
import { HomeView } from "./views/home/HomeView";

vi.mock("./vault/appVault", () => ({
  vault: {
    pause: vi.fn(),
    flush: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn(),
    lock: vi.fn().mockResolvedValue(undefined),
    getState: () => ({ status: "empty", passwordChosen: false }),
  },
}));

vi.mock("@maroni/tzkt", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/tzkt")),
  getCombinedOperations: vi.fn(),
  getRelatedTokenTransfers: vi.fn(),
}));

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

const controlOf = (label: string) => {
  const matches = getApi()
    .list()
    .filter(control => control.label === label);
  expect(matches.map(control => `${control.role} "${control.label}"`)).toHaveLength(1);
  return matches[0]!;
};

const idOf = (label: string): string => controlOf(label).id;

const contact = mockImplicitContact(1);
let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  mockFileInput();
});

describe("desktop interactions that maroniApi could not drive before", () => {
  describe("with a page that can be reloaded", () => {
    const originalLocation = window.location;
    const reload = vi.fn();

    beforeAll(() => {
      Object.defineProperty(window, "location", { configurable: true, value: { reload } });
    });
    afterAll(() => {
      Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    });

    it("chooses a backup file and restores the wallet from it", async () => {
      const account = mockLedgerAccount(0);
      const backup = {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([account]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
        "persist:root": null,
        user_requirements_nonce: null,
      };
      render(<RestoreBackupFile goToStep={vi.fn()} />, { store });
      expect(controlOf("Import Wallet").enabled).toBe(false);

      expect(
        drive(api =>
          api.setFiles(idOf("Upload File"), [
            { name: "backup.json", content: JSON.stringify(backup), type: "application/json" },
          ])
        )
      ).toBe(true);
      // The form validates when focus leaves the field, as it does for a person.
      drive(api => api.press());
      await waitFor(() => expect(controlOf("Import Wallet").enabled).toBe(true));
      drive(api => api.invoke(idOf("Import Wallet")));

      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    });
  });

  it("chooses a CSV file for a batch, clearing the missing-file error", async () => {
    render(<CSVFileUploadForm />, { store });

    drive(api => api.invoke(idOf("CSV file")));
    drive(api => api.press());
    expect(await screen.findByText("File is required")).toBeVisible();

    expect(
      drive(api =>
        api.setFiles(idOf("CSV file"), [
          { name: "batch.csv", content: `${contact.pkh},1.5\n`, type: "text/csv" },
        ])
      )
    ).toBe(true);
    drive(api => api.press());

    await waitFor(() => expect(screen.queryByText("File is required")).not.toBeInTheDocument());
    expect(screen.getByLabelText<HTMLInputElement>("CSV file").files?.[0]?.name).toBe("batch.csv");
  });

  it("hovers the address pill, then resets it by leaving or by pressing outside", () => {
    render(<AddressPill address={parseImplicitPkh(contact.pkh)} />, { store });
    const pill = screen
      .getByTestId("address-pill")
      .querySelector<HTMLElement>("[data-maroni-control]")!;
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
    const form = useAppForm({ defaultValues: { destination: "" } });
    return (
      <form.AppForm>
        <form.AppField name="destination">
          {() => (
            <AddressAutocomplete
              allowUnknown
              contacts={[mockImplicitContact(0), contact]}
              label="To"
            />
          )}
        </form.AppField>
      </form.AppForm>
    );
  };

  it("picks a suggested contact, which listens for mouse down only", () => {
    render(<Destination />, { store });
    drive(api => api.invoke(idOf("To")));
    drive(api => api.invoke(idOf(contact.name)));
    expect(screen.getByTestId("real-address-input-destination")).toHaveValue("");

    expect(drive(api => api.press(idOf(contact.name)))).toBe(true);

    expect(screen.getByTestId("real-address-input-destination")).toHaveValue(contact.pkh);
  });

  it("closes the account drawer with Escape, which only the document listens for", async () => {
    const account = mockMnemonicAccount(1);
    addTestAccounts(store, [mockMnemonicAccount(0), account]);
    vi.mocked(getCombinedOperations).mockResolvedValue([]);
    vi.mocked(getRelatedTokenTransfers).mockResolvedValue([]);
    render(<HomeView />, { store });

    drive(api => api.invoke(idOf(`Select account: ${account.label} (${account.address.pkh})`)));
    expect(await screen.findByTestId(`account-card-${account.address.pkh}`)).toBeVisible();

    expect(drive(api => api.pressGlobalKey("Escape"))).toBe(true);

    await waitFor(() =>
      expect(screen.queryByTestId(`account-card-${account.address.pkh}`)).not.toBeInTheDocument()
    );
  });
});

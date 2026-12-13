import { mockLedgerAccount } from "@maroni/core";
import {
  accountsActions,
  createMemoryQueryStorage,
  makeQueryClient,
  makeStore,
} from "@maroni/state";

import { type VaultStorage, createVault } from "./vault";
import { VaultGate } from "./VaultGate";
import { act, render, screen, userEvent, waitFor } from "../mocks/testUtils";

// Setting a wallet up and opening it derive keys in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 60_000 });

const PASSWORD = "Wallet password 42!";

const memoryStorage = (entries: Map<string, string>): VaultStorage => ({
  getItem: key => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value);
  },
  removeItem: key => {
    entries.delete(key);
  },
});

const makeVault = (entries: Map<string, string>) => {
  const store = makeStore();
  const vault = createVault({
    store,
    queryClient: makeQueryClient(),
    storage: memoryStorage(entries),
    session: memoryStorage(new Map()),
    queryStorage: createMemoryQueryStorage,
    reload: vi.fn(),
    report: vi.fn(),
  });
  return { store, vault };
};

const App = () => <p>The app</p>;

describe("<VaultGate />", () => {
  it("shows the app while a wallet is set up, without a lock screen in between", async () => {
    const entries = new Map<string, string>();
    const { store, vault } = makeVault(entries);
    render(
      <VaultGate vault={vault}>
        <App />
      </VaultGate>,
      { store }
    );
    expect(screen.getByText("The app")).toBeVisible();

    await act(() => vault.create(PASSWORD));
    act(() => {
      store.dispatch(accountsActions.addAccount(mockLedgerAccount(0)));
    });

    await waitFor(() => expect(vault.getState()).toEqual({ status: "open" }));
    expect(screen.getByText("The app")).toBeVisible();
    expect(screen.queryByTestId("lock-screen")).not.toBeInTheDocument();
    expect(entries.size).toBeGreaterThan(0);
  });

  it("shows the lock screen for a stored wallet, and the app once it is unlocked", async () => {
    const entries = new Map<string, string>();
    const setUp = makeVault(entries);
    await setUp.vault.create(PASSWORD);
    setUp.store.dispatch(accountsActions.addAccount(mockLedgerAccount(0)));
    await waitFor(() => expect(setUp.vault.getState()).toEqual({ status: "open" }));
    await setUp.vault.flush();

    const user = userEvent.setup();
    const { store, vault } = makeVault(entries);
    render(
      <VaultGate vault={vault}>
        <App />
      </VaultGate>,
      { store }
    );
    expect(screen.queryByText("The app")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Unlock Maroni" })).toBeVisible();

    await act(() => user.type(screen.getByLabelText("Password"), `${PASSWORD}{Enter}`));

    expect(await screen.findByText("The app")).toBeVisible();
    expect(store.getState().accounts.items).toEqual([mockLedgerAccount(0)]);
  });

  it("opens the Off-board dialog from the lock screen", async () => {
    const user = userEvent.setup();
    const { store, vault } = makeVault(
      new Map([["maroni:desktop:v1:accounts", JSON.stringify({ items: "sealed" })]])
    );
    render(
      <VaultGate vault={vault}>
        <App />
      </VaultGate>,
      { store }
    );

    await act(() => user.click(screen.getByRole("button", { name: "Off-board" })));

    expect(await screen.findByRole("heading", { name: "Off-board Wallet" })).toBeVisible();
  });
});

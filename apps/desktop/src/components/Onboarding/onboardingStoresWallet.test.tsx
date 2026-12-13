import {
  DESKTOP_ACCOUNTS_KEY,
  type MaroniStore,
  createMemoryQueryStorage,
  makeQueryClient,
  makeStore,
  readStoredDesktopWallet,
} from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { MasterPassword } from "./masterPassword/MasterPassword";
import { useOnboardingModal } from "./useOnboardingModal";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";
import { type Vault, type VaultStorage, createVault } from "../../vault/vault";

// Choosing the password wraps the key twice, and the seed phrase is encrypted: each in 600k
// PBKDF2 iterations.
vi.setConfig({ testTimeout: 60_000 });

// The app's vault, here one over the test's store and storage of its own, so that what onboarding
// stores can be read back.
const app = vi.hoisted(() => ({ vault: null as Vault | null }));
vi.mock("../../vault/appVault", () => ({
  vault: new Proxy(
    {},
    {
      get: (_target, property) => {
        if (app.vault === null) {
          throw new Error("No vault for this test");
        }
        return Reflect.get(app.vault, property);
      },
    }
  ),
}));

// The social sign-in answers with the flow suite's first account.
vi.mock("@maroni/social-auth", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  forIDP: vi.fn(() => ({
    getCredentials: () =>
      Promise.resolve({
        secretKey: "edsk3QoqBuvdamxouPhin7swCvkQNgq4jP5KZPbwWNnwdZpSpJiEbq",
        name: "Alice",
        id: "alice-id",
        email: "alice@example.com",
      }),
  })),
}));

const CHOSEN = "Chosen password 42!";

const storageOf = (entries: Map<string, string>): VaultStorage => ({
  getItem: key => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value);
  },
  removeItem: key => {
    entries.delete(key);
  },
});

let store: MaroniStore;
let entries: Map<string, string>;

beforeEach(() => {
  // No network: TzKT knows no account of the seed phrase, which so is not used yet.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response("null")))
  );
  store = makeStore();
  entries = new Map();
  app.vault = createVault({
    store,
    queryClient: makeQueryClient(),
    storage: storageOf(entries),
    session: storageOf(new Map()),
    queryStorage: createMemoryQueryStorage,
    reload: vi.fn(),
    report: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Onboarding has ended in a wallet that the next start finds stored, locked with the password.
const expectStoredWallet = async () => {
  // The key derivations take a while on a busy machine.
  await waitFor(() => expect(app.vault?.getState()).toEqual({ status: "open" }), {
    timeout: 30_000,
  });
  await waitFor(() => expect(entries.has(DESKTOP_ACCOUNTS_KEY)).toBe(true));
  expect(readStoredDesktopWallet(storageOf(entries)).kind).toBe("locked");
  expect(JSON.parse(entries.get(DESKTOP_ACCOUNTS_KEY) ?? "{}")).toHaveProperty("storageKey");
};

const choosePassword = async (user: ReturnType<typeof userEvent.setup>) => {
  await act(() => user.type(screen.getByLabelText("Password"), CHOSEN));
  await act(() => user.type(screen.getByLabelText("Confirm Password"), CHOSEN));
  await act(() => user.click(screen.getByRole("button", { name: "Submit" })));
};

describe("onboarding a new wallet", () => {
  it("stores the wallet encrypted once a seed phrase is imported with a new password", async () => {
    const user = userEvent.setup();
    render(
      <MasterPassword
        account={{
          type: "mnemonic",
          mnemonic: mnemonic1,
          label: "Main",
          derivationPathTemplate: "44'/1729'/?'/0'",
        }}
        onClose={vi.fn()}
      />,
      { store }
    );

    await choosePassword(user);

    await expectStoredWallet();
    expect(store.getState().accounts.items).toHaveLength(1);
  });

  it("has a password chosen before a social sign-in, then stores the wallet encrypted", async () => {
    const user = userEvent.setup();
    const Onboarding = () => {
      const { modalElement, onOpen } = useOnboardingModal();
      return (
        <>
          <button onClick={onOpen} type="button">
            Open onboarding
          </button>
          {modalElement}
        </>
      );
    };
    render(<Onboarding />, { store });
    await act(() => user.click(screen.getByRole("button", { name: "Open onboarding" })));
    await act(async () => user.click(await screen.findByRole("checkbox")));
    await act(() => user.click(screen.getByRole("button", { name: "Continue" })));

    await act(() => user.click(screen.getByRole("button", { name: "Google SSO" })));
    expect(await screen.findByRole("heading", { name: "Choose a Password" })).toBeVisible();
    expect(entries.size).toBe(0);
    await choosePassword(user);

    await expectStoredWallet();
    expect(store.getState().accounts.items).toEqual([
      expect.objectContaining({ type: "social", idp: "google" }),
    ]);
  });
});

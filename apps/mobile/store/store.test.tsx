import { render, screen, waitFor } from "@testing-library/react-native";
import { mockMnemonicAccount } from "@maroni/core";
import { DECRYPTION_ERROR, PASSWORD_ATTEMPTS_STORAGE_KEY, encrypt } from "@maroni/crypto";
import {
  MaroniStoreProvider,
  StoreHydrationGate,
  accountsActions,
  addTestAccount,
} from "@maroni/state";
import { Text } from "react-native";

import type * as StoreModuleExports from "./store";

// AsyncStorage is a native module; this in-memory replacement keeps its data across
// `vi.resetModules()`, the way the device keeps it across an app restart.
const { asyncStorage, disk } = vi.hoisted(() => {
  const disk = new Map<string, string>();
  return {
    disk,
    asyncStorage: {
      getItem: vi.fn((key: string) => Promise.resolve(disk.get(key) ?? null)),
      setItem: vi.fn((key: string, value: string) => {
        disk.set(key, value);
        return Promise.resolve();
      }),
      removeItem: vi.fn((key: string) => {
        disk.delete(key);
        return Promise.resolve();
      }),
      clear: vi.fn(() => {
        disk.clear();
        return Promise.resolve();
      }),
    },
  };
});

vi.mock("@react-native-async-storage/async-storage", () => ({ default: asyncStorage }));

type StoreModule = typeof StoreModuleExports;

// A cold start: fresh store and persistor modules, only AsyncStorage carries over.
const coldStart = async (): Promise<StoreModule> => {
  vi.resetModules();
  return import("./store");
};

const waitForRehydration = ({ persistor }: StoreModule) =>
  waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));

describe("mobile store persistence", () => {
  beforeEach(() => {
    disk.clear();
  });

  it("lets the hydration gate in the root layout open on a cold start", async () => {
    const { persistor, default: store } = await coldStart();

    await render(
      <MaroniStoreProvider store={store}>
        <StoreHydrationGate loading={<Text>Restoring wallet</Text>} persistor={persistor}>
          <Text>App ready</Text>
        </StoreHydrationGate>
      </MaroniStoreProvider>
    );

    expect(await screen.findByText("App ready")).toBeTruthy();
    expect(persistor.getState().bootstrapped).toBe(true);
  });

  it("restores accounts written to AsyncStorage before a restart", async () => {
    const account = mockMnemonicAccount(0, { label: "Persisted" });
    const firstRun = await coldStart();
    await waitForRehydration(firstRun);

    addTestAccount(firstRun.default, account);
    firstRun.default.dispatch(accountsActions.setCurrent(account.address.pkh));
    firstRun.default.dispatch(accountsActions.setPassword("in-memory only"));
    await firstRun.persistor.flush();

    expect(disk.has("persist:accounts")).toBe(true);
    expect(disk.get("persist:accounts")).not.toContain("in-memory only");

    const secondRun = await coldStart();
    await waitForRehydration(secondRun);

    const { accounts } = secondRun.default.getState();
    expect(accounts.items).toEqual([account]);
    expect(accounts.current).toBe(account.address.pkh);
    expect(accounts.password).toBe("");
  });

  it("forgets everything on purge (logout)", async () => {
    const firstRun = await coldStart();
    await waitForRehydration(firstRun);
    addTestAccount(firstRun.default, mockMnemonicAccount(0));
    await firstRun.persistor.flush();

    await firstRun.persistor.purge();

    expect(disk.has("persist:accounts")).toBe(false);
    const secondRun = await coldStart();
    await waitForRehydration(secondRun);
    expect(secondRun.default.getState().accounts.items).toEqual([]);
  });

  it("restores an account imported after a logout", async () => {
    const removed = mockMnemonicAccount(0, { label: "Removed" });
    const imported = mockMnemonicAccount(1, { label: "Imported" });
    const firstRun = await coldStart();
    await waitForRehydration(firstRun);
    addTestAccount(firstRun.default, removed);
    await firstRun.persistor.flush();

    // The logout in services/auth/useOnboardingAuth.ts: useResetState dispatches RESET_ALL,
    // then the persistor is purged.
    firstRun.default.dispatch({ type: "RESET_ALL" });
    await firstRun.persistor.purge();
    addTestAccount(firstRun.default, imported);
    await firstRun.persistor.flush();

    const secondRun = await coldStart();
    await waitForRehydration(secondRun);
    expect(secondRun.default.getState().accounts.items).toEqual([imported]);
  });

  // Two key derivations of 600k PBKDF2 iterations each.
  it("keeps the count of wrong passwords in AsyncStorage", { timeout: 30_000 }, async () => {
    const run = await coldStart();
    await waitForRehydration(run);
    // The copy of the package the store module has just loaded and configured.
    const { changeMnemonicPassword } = await import("@maroni/state");
    run.default.dispatch(
      accountsActions.setEncryptedSecrets({
        seedPhrases: { print: await encrypt("seed words", "the right password") },
        secretKeys: {},
      })
    );

    await expect(
      run.default.dispatch(
        changeMnemonicPassword({ currentPassword: "wrong", newPassword: "a new password" })
      )
    ).rejects.toThrow(DECRYPTION_ERROR);

    expect(disk.get(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(
      JSON.stringify({ failedCount: 1, lockedUntilMs: null })
    );
  });
});

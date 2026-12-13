import { mockLedgerAccount } from "@maroni/core";
import {
  DESKTOP_ACCOUNTS_KEY,
  DESKTOP_ROOT_KEY,
  VERSION,
  makePersistedStore,
  mockToast,
  persistStore,
  prepareDesktopBackup,
  readStoredDesktopWallet,
} from "@maroni/state";
import type * as MaroniState from "@maroni/state";
import { fileUploadMock } from "@maroni/test-utils";
import encryptedFixture from "@maroni/test-utils/backups/EncryptedBackupV1.json";

import { RestoreBackupFile } from "./RestoreBackupFile";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";
import { vault as persistor } from "../../../vault/appVault";

vi.mock("../../../vault/appVault", () => ({
  vault: {
    pause: vi.fn(),
    flush: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn(),
    lock: vi.fn().mockResolvedValue(undefined),
    getState: () => ({ status: "empty", passwordChosen: false }),
  },
}));

// The real function, watched, so that a test can see whether a restore went on.
vi.mock("@maroni/state", async importOriginal => {
  const actual = await importOriginal<typeof MaroniState>();
  return { ...actual, prepareDesktopBackup: vi.fn(actual.prepareDesktopBackup) };
});

// A chosen file whose reading ends only when `release` is called.
const heldFile = (content: unknown) => {
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const text = JSON.stringify(content);
  const file = new File([text], "backup.json", { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: async () => {
      await gate;
      return text;
    },
  });
  return { file, release: () => release?.() };
};

const originalLocation = window.location;
const reload = vi.fn();

beforeAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: { reload } });
});
afterAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

const goToStep = vi.fn();

const uploadAndImportFile = async (content: unknown) => {
  const user = userEvent.setup();
  await act(() => user.upload(screen.getByLabelText("Upload File"), fileUploadMock(content)));
  await act(() => user.click(screen.getByRole("button", { name: "Import Wallet" })));
};

const uploadAndImport = async (items: unknown[]) =>
  uploadAndImportFile({
    "persist:accounts": JSON.stringify({
      items: JSON.stringify(items),
      _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
    }),
    "persist:root": null,
    user_requirements_nonce: null,
  });

describe("<RestoreBackupFile />", () => {
  it.each([
    [
      "a plain file",
      {
        "persist:accounts": JSON.stringify({
          items: JSON.stringify([mockLedgerAccount(0)]),
          _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
        }),
      },
    ],
    ["an encrypted file", encryptedFixture],
  ])(
    "stops when the step is left while %s is being read: nothing is written and no step follows",
    async (_, content) => {
      localStorage.setItem("persist:accounts", "original accounts");
      const user = userEvent.setup();
      const { file, release } = heldFile(content);
      const { unmount } = render(<RestoreBackupFile goToStep={goToStep} />);

      await act(() => user.upload(screen.getByLabelText("Upload File"), file));
      await act(() => user.click(screen.getByRole("button", { name: "Import Wallet" })));
      // Back or Close takes the step away.
      unmount();
      release();
      await act(async () => new Promise(resolve => setTimeout(resolve, 100)));

      expect(prepareDesktopBackup).not.toHaveBeenCalled();
      expect(goToStep).not.toHaveBeenCalled();
      expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
      expect(persistor.pause).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    }
  );

  it("asks for the file, and says that an encrypted one needs its password next", () => {
    render(<RestoreBackupFile goToStep={goToStep} />);

    expect(
      screen.getByText(
        "Select a JSON backup file. If the file is encrypted, Maroni asks for its password next."
      )
    ).toBeVisible();
    expect(screen.getByLabelText("Upload File")).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });

  it("requires a backup file", async () => {
    render(<RestoreBackupFile goToStep={goToStep} />);

    fireEvent.blur(screen.getByLabelText("Upload File"));

    await waitFor(() =>
      expect(screen.getByTestId("file-errors")).toHaveTextContent("File is required")
    );
  });

  it("restores a plain file as plain records in place of the empty wallet's, for the lock screen to encrypt after reload", async () => {
    const account = mockLedgerAccount(0);
    // The desktop records of the wallet being replaced, and a copy kept of an unreadable one.
    localStorage.setItem(DESKTOP_ACCOUNTS_KEY, "the empty wallet's accounts");
    localStorage.setItem(DESKTOP_ROOT_KEY, "the empty wallet's settings");
    localStorage.setItem(`${DESKTOP_ACCOUNTS_KEY}:unreadable`, "a copy kept");
    render(<RestoreBackupFile goToStep={goToStep} />);

    await uploadAndImport([account]);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(goToStep).not.toHaveBeenCalled();
    expect(persistor.pause).toHaveBeenCalledBefore(reload);
    expect(persistor.resume).not.toHaveBeenCalled();
    expect(localStorage.getItem(DESKTOP_ACCOUNTS_KEY)).toBeNull();
    expect(localStorage.getItem(DESKTOP_ROOT_KEY)).toBeNull();
    expect(localStorage.getItem(`${DESKTOP_ACCOUNTS_KEY}:unreadable`)).toBe("a copy kept");
    // After the reload, the lock screen converts it: a Ledger wallet chooses its password.
    expect(readStoredDesktopWallet(localStorage)).toEqual({ kind: "earlier", passwordCheck: null });
    const restored = makePersistedStore();
    const restoredPersistor = persistStore(restored);
    try {
      await waitFor(() => expect(restoredPersistor.getState().bootstrapped).toBe(true));
      expect(restored.getState().accounts.items).toEqual([account]);
    } finally {
      restoredPersistor.pause();
    }
  });

  it("rejects malformed accounts without changing the saved wallet or restarting", async () => {
    localStorage.setItem("persist:accounts", "original accounts");
    localStorage.setItem("persist:root", "original settings");
    render(<RestoreBackupFile goToStep={goToStep} />);

    await uploadAndImport([null]);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Import Wallet" })).toBeEnabled()
    );
    expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
    expect(localStorage.getItem("persist:root")).toBe("original settings");
    expect(persistor.pause).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("goes on to the password of an encrypted file, without restoring anything yet", async () => {
    localStorage.setItem("persist:accounts", "original accounts");
    render(<RestoreBackupFile goToStep={goToStep} />);

    await uploadAndImportFile(encryptedFixture);

    await waitFor(() =>
      expect(goToStep).toHaveBeenCalledWith({
        type: "restoreBackupPassword",
        file: encryptedFixture,
      })
    );
    expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
    expect(persistor.pause).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("says that an encrypted file of an unknown version is an invalid backup file", async () => {
    render(<RestoreBackupFile goToStep={goToStep} />);

    await uploadAndImportFile({ ...encryptedFixture, version: 2 });

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ status: "error", description: "Invalid backup file." })
      )
    );
    expect(goToStep).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

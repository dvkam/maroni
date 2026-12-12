import { mockLedgerAccount } from "@maroni/core";
import {
  VERSION,
  makePersistedStore,
  mockToast,
  persistStore,
  prepareDesktopBackup,
} from "@maroni/state";
import type * as MaroniState from "@maroni/state";
import { fileUploadMock } from "@maroni/test-utils";
import encryptedFixture from "@maroni/test-utils/backups/EncryptedBackupV1.json";

import { RestoreBackupFile } from "./RestoreBackupFile";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";
import { persistor } from "../../../utils/persistor";

vi.mock("../../../utils/persistor", () => ({
  persistor: { pause: vi.fn(), flush: vi.fn().mockResolvedValue([]), persist: vi.fn() },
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

  it("restores a plain file without a password: drains persistence and starts with the restored Ledger account after reload", async () => {
    const account = mockLedgerAccount(0);
    render(<RestoreBackupFile goToStep={goToStep} />);

    await uploadAndImport([account]);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(goToStep).not.toHaveBeenCalled();
    expect(persistor.pause).toHaveBeenCalledBefore(vi.mocked(persistor.flush));
    expect(persistor.flush).toHaveBeenCalledBefore(reload);
    const nextStore = makePersistedStore();
    const nextPersistor = persistStore(nextStore);
    try {
      await waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
      expect(nextStore.getState().accounts.items).toEqual([account]);
    } finally {
      nextPersistor.pause();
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

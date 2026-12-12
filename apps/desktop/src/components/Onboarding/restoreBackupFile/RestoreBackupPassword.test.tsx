import { PASSWORD_ATTEMPTS_STORAGE_KEY, encryptWithAssociatedData } from "@maroni/crypto";
import {
  type EncryptedBackupFile,
  decryptBackupFile,
  makePersistedStore,
  makeStore,
  mockToast,
  persistStore,
  prepareDesktopBackup,
  readBackupFile,
} from "@maroni/state";
import type * as MaroniState from "@maroni/state";
import { fileUploadMock } from "@maroni/test-utils";
import encryptedFixture from "@maroni/test-utils/backups/EncryptedBackupV1.json";

import { RestoreBackupPassword } from "./RestoreBackupPassword";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";
import { persistor } from "../../../utils/persistor";
import { useOnboardingModal } from "../useOnboardingModal";

vi.mock("../../../utils/persistor", () => ({
  persistor: { pause: vi.fn(), flush: vi.fn().mockResolvedValue([]), persist: vi.fn() },
}));

// The real functions, watched, so that a test can hold a decryption and see what ran after it.
vi.mock("@maroni/state", async importOriginal => {
  const actual = await importOriginal<typeof MaroniState>();
  return {
    ...actual,
    decryptBackupFile: vi.fn(actual.decryptBackupFile),
    prepareDesktopBackup: vi.fn(actual.prepareDesktopBackup),
  };
});

const WRONG_OR_DAMAGED = "Wrong password, or the file is damaged.";

// An encrypted backup file holding `text`, as the desktop app saves one.
const encryptedFileHolding = async (text: string, password: string) => {
  const { iterations, salt, iv, data } = await encryptWithAssociatedData(
    text,
    password,
    "maroni-backup/1"
  );
  const content = readBackupFile(
    JSON.stringify({
      format: "maroni-backup",
      version: 1,
      kdf: { name: "PBKDF2-SHA256", iterations },
      salt,
      iv,
      data,
    })
  );
  if (!content.encrypted) {
    throw new Error("Expected an encrypted file");
  }
  return content.file;
};

// Each try of a password derives a key in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 30_000 });

const originalLocation = window.location;
const reload = vi.fn();

beforeAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: { reload } });
});
afterAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

// The fixture file an earlier version of this code encrypted, and the password it was saved with.
const file = encryptedFixture as EncryptedBackupFile;
const FIXTURE_PASSWORD = "fixture backup password";

const submitPassword = async (password: string) => {
  const user = userEvent.setup();
  const field = screen.getByLabelText("Password");
  await act(() => user.type(field, password));
  await act(() => user.keyboard("{Enter}"));
  return { user, field };
};

describe("<RestoreBackupPassword />", () => {
  it("asks for the password the file was saved with, in a field that has the focus", () => {
    render(<RestoreBackupPassword file={file} />);

    expect(screen.getByRole("heading", { name: "Backup File Password" })).toBeVisible();
    expect(
      screen.getByText("This backup file is encrypted. Enter the password it was saved with.")
    ).toBeVisible();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Import Wallet" })).toBeDisabled();
  });

  it("restores the wallet in the file with its password, on Enter", async () => {
    render(<RestoreBackupPassword file={file} />);

    await submitPassword(FIXTURE_PASSWORD);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(persistor.pause).toHaveBeenCalledBefore(vi.mocked(persistor.flush));
    const nextStore = makePersistedStore();
    const nextPersistor = persistStore(nextStore);
    try {
      await waitFor(() => expect(nextPersistor.getState().bootstrapped).toBe(true));
      expect(nextStore.getState().accounts.items.map(account => account.label)).toEqual([
        "Restored account 0",
        "Bahador",
      ]);
    } finally {
      nextPersistor.pause();
    }
  });

  it("says at the field that the password is wrong or the file damaged, changing nothing and counting nothing", async () => {
    localStorage.setItem("persist:accounts", "original accounts");
    localStorage.setItem("persist:root", "original settings");
    render(<RestoreBackupPassword file={file} />);

    const { user, field } = await submitPassword("not the file password");

    await waitFor(() => expect(field).toHaveAccessibleDescription(WRONG_OR_DAMAGED));
    expect(field).toBeInvalid();
    expect(screen.getByRole("alert")).toHaveTextContent(WRONG_OR_DAMAGED);
    expect(field).toHaveValue("not the file password");
    expect(mockToast).not.toHaveBeenCalled();
    expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
    expect(localStorage.getItem("persist:root")).toBe("original settings");
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBeNull();
    expect(persistor.pause).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();

    // Editing the password takes the message away.
    await act(() => user.type(field, "!"));
    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
  });

  it("is checked while a wallet stored here waits after wrong passwords", async () => {
    const wait = JSON.stringify({ failedCount: 3, lockedUntilMs: Date.now() + 60_000 });
    localStorage.setItem(PASSWORD_ATTEMPTS_STORAGE_KEY, wait);
    render(<RestoreBackupPassword file={file} />);

    await submitPassword(FIXTURE_PASSWORD);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBe(wait);
  });

  it("says that a file whose fields have the wrong sizes is invalid, not that the password is wrong", async () => {
    render(<RestoreBackupPassword file={{ ...file, iv: "00".repeat(16) }} />);

    const { field } = await submitPassword(FIXTURE_PASSWORD);

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ status: "error", description: "Invalid backup file." })
      )
    );
    expect(field).toBeValid();
    expect(reload).not.toHaveBeenCalled();
  });

  it("says that a file which decrypts but holds no backup is invalid, changing nothing", async () => {
    localStorage.setItem("persist:accounts", "original accounts");
    const notABackup = await encryptedFileHolding('{"not":"a backup"}', "file password");
    render(<RestoreBackupPassword file={notABackup} />);

    const { field } = await submitPassword("file password");

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ status: "error", description: "Invalid backup file." })
      )
    );
    expect(field).toBeValid();
    expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
    expect(persistor.pause).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("restoring an encrypted backup file in the onboarding dialog", () => {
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

  // Opens the dialog and goes as far as the password of the fixture file.
  const openPasswordStep = async () => {
    const user = userEvent.setup();
    // Restore from Backup is offered to a wallet with no account yet.
    render(<Onboarding />, { store: makeStore() });

    await act(() => user.click(screen.getByRole("button", { name: "Open onboarding" })));
    await act(async () => user.click(await screen.findByRole("checkbox")));
    await act(() => user.click(screen.getByRole("button", { name: "Continue" })));
    await act(() => user.click(screen.getByRole("button", { name: "I already have a wallet" })));
    await act(() => user.click(screen.getByRole("button", { name: "Restore from Backup" })));
    await act(() =>
      user.upload(screen.getByLabelText("Upload File"), fileUploadMock(encryptedFixture))
    );
    await act(() => user.click(screen.getByRole("button", { name: "Import Wallet" })));
    expect(await screen.findByRole("heading", { name: "Backup File Password" })).toBeVisible();
    return user;
  };

  it("asks for the password after the file, and goes back to choosing a file", async () => {
    const user = await openPasswordStep();
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveFocus());

    await act(() => user.click(screen.getByRole("button", { name: "Back" })));

    expect(await screen.findByRole("heading", { name: "Restore from Backup" })).toBeVisible();
    expect(screen.getByLabelText("Upload File")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("stops a restore whose step was left with Back while the file was being decrypted", async () => {
    localStorage.setItem("persist:accounts", "original accounts");
    const user = await openPasswordStep();
    // The decryption waits until the step has been left, then decrypts the file as it would.
    let leave: (() => void) | undefined;
    const left = new Promise<void>(resolve => {
      leave = resolve;
    });
    let decrypted = false;
    const realDecrypt = (await vi.importActual<typeof MaroniState>("@maroni/state"))
      .decryptBackupFile;
    vi.mocked(decryptBackupFile).mockImplementationOnce(async (held, password) => {
      await left;
      const text = await realDecrypt(held, password);
      decrypted = true;
      return text;
    });

    await act(() => user.type(screen.getByLabelText("Password"), FIXTURE_PASSWORD));
    await act(() => user.keyboard("{Enter}"));
    await waitFor(() => expect(decryptBackupFile).toHaveBeenCalledTimes(1));
    await act(() => user.click(screen.getByRole("button", { name: "Back" })));
    expect(await screen.findByRole("heading", { name: "Restore from Backup" })).toBeVisible();
    leave?.();
    await waitFor(() => expect(decrypted).toBe(true));
    // Long enough for a restore that went on to reach the next step.
    await act(async () => new Promise(resolve => setTimeout(resolve, 100)));

    expect(prepareDesktopBackup).not.toHaveBeenCalled();
    expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
    expect(persistor.pause).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

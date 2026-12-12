import { mockLedgerAccount, mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  decryptBackupFile,
  makeStore,
  mockToast,
  readBackupFile,
} from "@maroni/state";
import { encryptedMnemonic1 } from "@maroni/test-utils";

import { useSaveBackup } from "./useSaveBackup";
import { act, render, screen, userEvent, waitFor } from "../mocks/testUtils";

// Encrypting and checking the file derive keys in 600k PBKDF2 iterations each.
vi.setConfig({ testTimeout: 30_000 });

// The wallet's password: the fixture seed phrase is encrypted with it.
const WALLET_PASSWORD = "123123123";

const SaveBackup = () => {
  const { content, onOpen } = useSaveBackup();
  return (
    <>
      <button onClick={onOpen} type="button">
        Download backup file
      </button>
      {content}
    </>
  );
};

// The files the download saved: their names and texts.
const saved: { name: string; text: string }[] = [];

beforeEach(() => {
  saved.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    saved.push({
      name: this.download,
      text: decodeURIComponent(this.href.replace("data:text/json;charset=utf-8,", "")),
    });
  });
  // What the wallet stores, which the file is a copy of.
  localStorage.setItem("persist:accounts", JSON.stringify({ items: '[{"label":"Main"}]' }));
  localStorage.setItem("persist:root", "{}");
});

const decryptSaved = async (password: string) => {
  expect(saved).toHaveLength(1);
  const content = readBackupFile(saved[0]!.text);
  if (!content.encrypted) {
    throw new Error("The saved file is not encrypted");
  }
  return decryptBackupFile(content.file, password);
};

// Everything this page keeps where a script could read it afterwards.
const kept = () =>
  [localStorage, sessionStorage]
    .flatMap(storage =>
      Array.from({ length: storage.length }, (_, index) => {
        const key = storage.key(index) ?? "";
        return `${key}=${storage.getItem(key) ?? ""}`;
      })
    )
    .join("\n");

describe("useSaveBackup", () => {
  describe("in a wallet with a password", () => {
    let store: MaroniStore;

    beforeEach(() => {
      store = makeStore();
      const account = mockMnemonicAccount(0);
      store.dispatch(
        accountsActions.addMnemonicAccounts({
          seedFingerprint: account.seedFingerPrint,
          accounts: [account],
          encryptedMnemonic: encryptedMnemonic1,
        })
      );
    });

    it("saves the file encrypted with the verified password, then forgets it", async () => {
      const user = userEvent.setup();
      const log = vi.spyOn(console, "log");
      render(<SaveBackup />, { store });

      await act(() => user.click(screen.getByRole("button", { name: "Download backup file" })));
      expect(screen.getByText("Enter your master password for Maroni.")).toBeVisible();
      await act(() => user.type(screen.getByLabelText("Password"), WALLET_PASSWORD));
      await act(() => user.click(screen.getByRole("button", { name: "Submit" })));

      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]!.name).toMatch(/^MaroniBackup_\d{4}-\d{2}-\d{2}\.json$/);
      expect(saved[0]!.text).not.toContain("Main");
      await expect(decryptSaved(WALLET_PASSWORD)).resolves.toBe(
        JSON.stringify({
          "persist:accounts": localStorage.getItem("persist:accounts"),
          "persist:root": "{}",
          user_requirements_nonce: null,
        })
      );

      // The dialog closes, and opened again it holds no password.
      await waitFor(() => expect(screen.queryByLabelText("Password")).not.toBeInTheDocument());
      await act(() => user.click(screen.getByRole("button", { name: "Download backup file" })));
      expect(screen.getByLabelText("Password")).toHaveValue("");
      expect(kept()).not.toContain(WALLET_PASSWORD);
      expect(JSON.stringify(log.mock.calls)).not.toContain(WALLET_PASSWORD);
    });

    it("saves nothing with a wrong password", async () => {
      const user = userEvent.setup();
      render(<SaveBackup />, { store });

      await act(() => user.click(screen.getByRole("button", { name: "Download backup file" })));
      const field = screen.getByLabelText("Password");
      await act(() => user.type(field, "not the password"));
      await act(() => user.click(screen.getByRole("button", { name: "Submit" })));

      await waitFor(() => expect(field).toHaveAccessibleDescription("Wrong password."));
      expect(saved).toEqual([]);
    });

    it("saves nothing, keeps the dialog open and says so when the file cannot be encrypted", async () => {
      const user = userEvent.setup();
      // Only the file's encryption fails: checking the password decrypts, it does not encrypt.
      const encrypt = vi
        .spyOn(crypto.subtle, "encrypt")
        .mockRejectedValueOnce(new Error("The file could not be encrypted."));
      render(<SaveBackup />, { store });

      await act(() => user.click(screen.getByRole("button", { name: "Download backup file" })));
      await act(() => user.type(screen.getByLabelText("Password"), WALLET_PASSWORD));
      await act(() => user.click(screen.getByRole("button", { name: "Submit" })));

      // The app's error notice, with its own plain sentence for an unexpected failure.
      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ status: "error" }))
      );
      expect(encrypt).toHaveBeenCalledTimes(1);
      expect(saved).toEqual([]);
      expect(screen.getByLabelText("Password")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
      encrypt.mockRestore();
    });
  });

  describe("in a wallet with no seed phrase or secret key", () => {
    // Strong enough for the form: 12 characters, an uppercase letter, a number and a "!".
    const CHOSEN = "Backup file password 42!";

    it("has a password chosen for the file, says what it is for, and encrypts the file with it", async () => {
      const user = userEvent.setup();
      const store = makeStore();
      addTestAccount(store, mockLedgerAccount(0));
      render(<SaveBackup />, { store });

      await act(() => user.click(screen.getByRole("button", { name: "Download backup file" })));

      expect(screen.getByRole("heading", { name: "Backup File Password" })).toBeVisible();
      expect(
        screen.getByText(
          "Choose a password for this backup file. You will need it to restore your wallet from the file. Maroni does not keep it."
        )
      ).toBeVisible();
      expect(screen.queryByText(/master password/i)).not.toBeInTheDocument();
      const password = screen.getByLabelText("Password");
      expect(password).toHaveAttribute("placeholder", "Enter a password for the file");

      await act(() => user.type(password, CHOSEN));
      await act(() => user.type(screen.getByLabelText("Confirm Password"), CHOSEN));
      await act(() => user.click(screen.getByRole("button", { name: "Submit" })));

      await waitFor(() => expect(saved).toHaveLength(1));
      await expect(decryptSaved(CHOSEN)).resolves.toContain('"persist:accounts"');
      await expect(decryptSaved("another password")).rejects.toThrow(
        "Wrong password, or the file is damaged."
      );
      await waitFor(() => expect(screen.queryByLabelText("Password")).not.toBeInTheDocument());
      expect(kept()).not.toContain(CHOSEN);
    });
  });
});

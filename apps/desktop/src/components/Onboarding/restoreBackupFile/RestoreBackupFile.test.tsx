import { mockLedgerAccount } from "@maroni/core";
import { VERSION, makePersistedStore, persistStore } from "@maroni/state";
import { fileUploadMock } from "@maroni/test-utils";

import { RestoreBackupFile } from "./RestoreBackupFile";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";
import { persistor } from "../../../utils/persistor";

vi.mock("../../../utils/persistor", () => ({
  persistor: { pause: vi.fn(), flush: vi.fn().mockResolvedValue([]), persist: vi.fn() },
}));

const originalLocation = window.location;
const reload = vi.fn();

beforeAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: { reload } });
});
afterAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

const uploadAndImport = async (items: unknown[]) => {
  const user = userEvent.setup();
  const file = fileUploadMock({
    "persist:accounts": JSON.stringify({
      items: JSON.stringify(items),
      _persist: JSON.stringify({ version: VERSION, rehydrated: true }),
    }),
    "persist:root": null,
    user_requirements_nonce: null,
  });
  await act(() => user.upload(screen.getByLabelText("Upload File"), file));
  await act(() => user.click(screen.getByRole("button", { name: "Import Wallet" })));
};

describe("<RestoreBackupFile />", () => {
  it("asks for the file only: the restore needs no password", () => {
    render(<RestoreBackupFile />);

    expect(
      screen.getByText(
        "Select a JSON backup file. Your accounts keep the password they had when it was saved."
      )
    ).toBeVisible();
    expect(screen.getByLabelText("Upload File")).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });

  it("requires a backup file", async () => {
    render(<RestoreBackupFile />);

    fireEvent.blur(screen.getByLabelText("Upload File"));

    await waitFor(() =>
      expect(screen.getByTestId("file-errors")).toHaveTextContent("File is required")
    );
  });

  it("drains persistence and starts with the restored Ledger account after reload", async () => {
    const account = mockLedgerAccount(0);
    render(<RestoreBackupFile />);

    await uploadAndImport([account]);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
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
    render(<RestoreBackupFile />);

    await uploadAndImport([null]);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Import Wallet" })).toBeEnabled()
    );
    expect(localStorage.getItem("persist:accounts")).toBe("original accounts");
    expect(localStorage.getItem("persist:root")).toBe("original settings");
    expect(persistor.pause).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

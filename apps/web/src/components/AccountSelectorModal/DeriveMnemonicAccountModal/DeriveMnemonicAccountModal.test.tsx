import { mockMnemonicAccount } from "@maroni/core";
import { PasswordWaitError, WrongPasswordError } from "@maroni/crypto";
import {
  type MaroniStore,
  addTestAccount,
  makeStore,
  mockToast,
  useDeriveMnemonicAccount,
} from "@maroni/state";
import { CustomError } from "@maroni/utils";

import { DeriveMnemonicAccountModal } from "./DeriveMnemonicAccountModal";
import { confirmAccountSave } from "../../../utils/store";
import {
  act,
  dynamicModalContextMock,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "../../../testUtils";

let store: MaroniStore;

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useDeriveMnemonicAccount: vi.fn(),
}));

vi.mock("../../../utils/store", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("../../../utils/store")),
  confirmAccountSave: vi.fn(),
}));

const mockDeriveMnemonicAccount = vi.fn();

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, mockMnemonicAccount(0));

  vi.mocked(useDeriveMnemonicAccount).mockImplementation(() => mockDeriveMnemonicAccount);
  vi.mocked(confirmAccountSave).mockResolvedValue();
});

describe("<DeriveMnemonicAccountModal />", () => {
  it("renders the NameAccountModal with correct subtitle", async () => {
    const account = mockMnemonicAccount(0);
    await renderInModal(<DeriveMnemonicAccountModal account={account} />, store);

    await waitFor(() => {
      expect(screen.getByText("Name your account")).toBeVisible();
    });

    expect(
      screen.getByText(`Name the new account derived from seedphrase ${account.seedFingerPrint}`)
    ).toBeVisible();

    expect(screen.getByTestId("advanced-section")).toBeVisible();
  });

  it("handles name submission and opens confirm password modal", async () => {
    const user = userEvent.setup();

    const account = mockMnemonicAccount(0);
    await renderInModal(<DeriveMnemonicAccountModal account={account} />, store);
    await act(() => user.type(screen.getByLabelText("Account name (optional)"), "Test Account"));
    await act(() => user.click(screen.getByRole("button", { name: "Continue" })));

    await waitFor(() => {
      expect(screen.getByTestId("master-password-modal")).toBeVisible();
    });
  });

  it("selects the derived account and closes the modal only after saving finishes", async () => {
    const previousAccount = store.getState().accounts.current;
    const saved = Promise.withResolvers<void>();
    vi.mocked(confirmAccountSave).mockReturnValueOnce(saved.promise);
    const newAccount = mockMnemonicAccount(1);
    mockDeriveMnemonicAccount.mockResolvedValue(newAccount);

    const { onClose } = dynamicModalContextMock;
    const user = userEvent.setup();

    const account = mockMnemonicAccount(0);
    await renderInModal(<DeriveMnemonicAccountModal account={account} />, store);

    await act(() => user.type(screen.getByLabelText("Account name (optional)"), newAccount.label));
    await act(() => user.click(screen.getByRole("button", { name: "Continue" })));
    await act(() => user.type(screen.getByLabelText("Password"), "test-password"));
    await act(() => user.click(screen.getByRole("button", { name: "Submit" })));
    await waitFor(() => expect(confirmAccountSave).toHaveBeenCalledTimes(1));

    expect(mockDeriveMnemonicAccount).toHaveBeenCalledWith({
      fingerPrint: account.seedFingerPrint,
      password: "test-password",
      label: newAccount.label,
      curve: "ed25519",
      derivationPath: "44'/1729'/?'/0'",
    });

    expect(store.getState().accounts.current).toBe(previousAccount);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      saved.resolve();
      await saved.promise;
    });
    await waitFor(() => {
      expect(store.getState().accounts.current).toBe(newAccount.address.pkh);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  const submitPassword = async (password: string) => {
    const user = userEvent.setup();
    await renderInModal(<DeriveMnemonicAccountModal account={mockMnemonicAccount(0)} />, store);
    await act(() => user.click(screen.getByRole("button", { name: "Continue" })));
    const field = await screen.findByLabelText("Password");
    await act(() => user.type(field, password));
    await act(() => user.click(screen.getByRole("button", { name: "Submit" })));
    return { user, field };
  };

  it("says at the password field that the password is wrong, until it is edited", async () => {
    mockDeriveMnemonicAccount.mockRejectedValue(new WrongPasswordError(null, Date.now()));

    const { user, field } = await submitPassword("wrong password");

    await waitFor(() => expect(field).toBeInvalid());
    expect(field).toHaveAccessibleDescription("Wrong password.");
    expect(field).toHaveValue("wrong password");
    expect(mockToast).not.toHaveBeenCalled();
    expect(store.getState().errors).toEqual([]);
    expect(dynamicModalContextMock.onClose).not.toHaveBeenCalled();

    await act(() => user.type(field, "!"));

    expect(field).toBeValid();
    expect(field).not.toHaveAccessibleDescription();
  });

  it("says how long to wait at the password field", async () => {
    const wait = new PasswordWaitError(Date.now() + 60_000, Date.now());
    mockDeriveMnemonicAccount.mockRejectedValue(wait);

    const { field } = await submitPassword("test-password");

    await waitFor(() => expect(field).toHaveAccessibleDescription(wait.message));
    expect(field).toBeInvalid();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("shows any other failure as a notice", async () => {
    mockDeriveMnemonicAccount.mockRejectedValue(new CustomError("No seedphrase found"));

    const { field } = await submitPassword("test-password");

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Failed to derive new account",
          description: "No seedphrase found",
          status: "error",
        })
      )
    );
    expect(field).toBeValid();
  });
});

import {
  type MaroniStore,
  generate24WordMnemonic,
  makeStore,
  useGetDecryptedMnemonic,
  useIsPasswordSet,
  useRestoreFromMnemonic,
  useRestoreFromSecretKey,
} from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { SetupPassword } from "./SetupPassword";
import {
  act,
  dynamicModalContextMock,
  fireEvent,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "../../../testUtils";
import { CURVES } from "../AdvancedAccountSettings";
import { ImportantNoticeModal } from "../VerificationFlow/ImportantNoticeModal";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useRestoreFromMnemonic: vi.fn(),
  useRestoreFromSecretKey: vi.fn(),
  generate24WordMnemonic: vi.fn(),
  useGetDecryptedMnemonic: vi.fn(),
  useIsPasswordSet: vi.fn(),
}));

// mock the persistor
vi.mock("../../../utils/persistor", () => ({
  persistor: vi.fn(),
  setupPersistor: vi.fn(),
}));

const password = "Qwerty123123!23vcxz";

beforeEach(() => {
  vi.mocked(useGetDecryptedMnemonic).mockReturnValue(() => Promise.resolve(mnemonic1));
});

describe("<SetupPassword />", () => {
  describe.each(["mnemonic", "secret_key"] as const)("%s mode", mode => {
    describe("validations", () => {
      it("requires a password", async () => {
        await renderInModal(<SetupPassword mode={mode} />);

        const passwordInput = screen.getByLabelText("Set password");
        fireEvent.click(passwordInput);
        fireEvent.blur(passwordInput);

        await waitFor(() => expect(screen.getByText("Password is required")).toBeVisible());
      });

      it("requires a password confirmation", async () => {
        await renderInModal(<SetupPassword mode={mode} />);

        const passwordConfirmationInput = screen.getByLabelText("Confirm password");

        fireEvent.click(passwordConfirmationInput);
        fireEvent.blur(passwordConfirmationInput);

        await waitFor(() =>
          expect(screen.getByText("Password confirmation is required")).toBeVisible()
        );
      });

      it("requires the password and confirmation to match", async () => {
        await renderInModal(<SetupPassword mode={mode} />);

        const passwordInput = screen.getByLabelText("Set password");
        const passwordConfirmationInput = screen.getByLabelText("Confirm password");

        fireEvent.input(passwordInput, { target: { value: password } });
        fireEvent.blur(passwordInput);
        fireEvent.input(passwordConfirmationInput, { target: { value: "password_" } });

        fireEvent.blur(passwordConfirmationInput);

        await waitFor(() => expect(screen.getByText("Passwords do not match")).toBeVisible());

        fireEvent.input(passwordConfirmationInput, { target: { value: password } });
        fireEvent.blur(passwordConfirmationInput);

        await waitFor(() =>
          expect(screen.queryByText("Passwords do not match")).not.toBeInTheDocument()
        );
      });
    });
  });

  describe("secret_key mode", () => {
    it("doesn't render advanced section", async () => {
      await renderInModal(<SetupPassword mode="secret_key" />);

      expect(screen.queryByTestId("advanced-section")).not.toBeInTheDocument();
    });

    it("calls restoreFromSecretKey with default parameters", async () => {
      const user = userEvent.setup();
      const store = makeStore();
      const allFormValues = {
        current: {
          secretKey:
            "edskRicpWcBughiZrP7jDEXse7gMSwa1HG6CEEHZa9y6eBYfpoAii3BqFdemgfpehhbGjxgkPpECxqcCQReGNLsAsh46TwGDEA",
          secretKeyPassword: "",
        },
      };
      const mockRestoreFromSecretKey = vi.fn();
      vi.mocked(useRestoreFromSecretKey).mockReturnValue(mockRestoreFromSecretKey);

      await renderInModal(<SetupPassword mode="secret_key" />, store, allFormValues);

      const passwordInput = screen.getByLabelText("Set password");
      const passwordConfirmationInput = screen.getByLabelText("Confirm password");

      await act(() => user.type(passwordInput, password));
      await act(() => user.type(passwordConfirmationInput, password));

      const submitButton = screen.getByRole("button", { name: "Import wallet" });

      await act(() => user.click(submitButton));

      await waitFor(() => expect(mockRestoreFromSecretKey).toHaveBeenCalledTimes(1));
      expect(mockRestoreFromSecretKey).toHaveBeenCalledWith(
        allFormValues.current.secretKey,
        password,
        "Account"
      );
    });
  });

  describe("mnemonic mode", () => {
    let store: MaroniStore;
    const allFormValues = {
      current: { mnemonic: mnemonic1.split(" ").map(word => ({ val: word })) },
    };
    const mockRestoreFromMnemonic = vi.fn();

    beforeEach(() => {
      store = makeStore();
      vi.mocked(useRestoreFromMnemonic).mockReturnValue(mockRestoreFromMnemonic);
    });

    it("renders advanced section", async () => {
      await renderInModal(<SetupPassword mode="mnemonic" />, store, allFormValues);

      expect(screen.getByTestId("advanced-section")).toBeVisible();
    });

    it("calls restoreFromMnemonic with default parameters", async () => {
      const user = userEvent.setup();
      await renderInModal(<SetupPassword mode="mnemonic" />, store, allFormValues);

      const passwordInput = screen.getByLabelText("Set password");
      const passwordConfirmationInput = screen.getByLabelText("Confirm password");

      await act(() => user.type(passwordInput, password));
      await act(() => user.type(passwordConfirmationInput, password));

      const submitButton = screen.getByRole("button", { name: "Import wallet" });
      await act(() => user.click(submitButton));

      await waitFor(() => expect(mockRestoreFromMnemonic).toHaveBeenCalledTimes(1));
      expect(mockRestoreFromMnemonic).toHaveBeenCalledWith({
        mnemonic: mnemonic1,
        password: password,
        derivationPathTemplate: "44'/1729'/?'/0'",
        derivationPath: "44'/1729'/?'/0'",
        label: "Account",
        curve: "ed25519",
        isVerified: true,
      });
    });

    it.each(CURVES)("calls restoreFromMnemonic with curve %s", async curve => {
      const user = userEvent.setup();
      await renderInModal(<SetupPassword mode="mnemonic" />, store, allFormValues);

      const passwordInput = screen.getByLabelText("Set password");
      const passwordConfirmationInput = screen.getByLabelText("Confirm password");

      await act(() => user.type(passwordInput, password));
      await act(() => user.type(passwordConfirmationInput, password));

      await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));

      const curveButton = await screen.findByRole("button", { name: curve });
      await act(() => user.click(curveButton));

      const submitButton = screen.getByRole("button", { name: "Import wallet" });
      await act(() => user.click(submitButton));

      await waitFor(() => expect(mockRestoreFromMnemonic).toHaveBeenCalledTimes(1));
      expect(mockRestoreFromMnemonic).toHaveBeenCalledWith({
        mnemonic: mnemonic1,
        password: password,
        derivationPathTemplate: "44'/1729'/?'/0'",
        derivationPath: "44'/1729'/?'/0'",
        label: "Account",
        curve,
        isVerified: true,
      });
    });

    it("allows to amend the default derivation path", async () => {
      const user = userEvent.setup();
      await renderInModal(<SetupPassword mode="mnemonic" />, store, allFormValues);

      const passwordInput = screen.getByLabelText("Set password");
      const passwordConfirmationInput = screen.getByLabelText("Confirm password");

      await act(() => user.type(passwordInput, password));
      await act(() => user.type(passwordConfirmationInput, password));

      await act(() => user.click(screen.getByRole("button", { name: "Advanced" })));

      const derivationPathInput = screen.getByLabelText("Derivation path");
      await act(() => user.clear(derivationPathInput));
      await act(() => user.type(derivationPathInput, "m/44'/1729'/0'/0'/0'"));

      const submitButton = screen.getByRole("button", { name: "Import wallet" });
      await act(() => user.click(submitButton));

      await waitFor(() => expect(mockRestoreFromMnemonic).toHaveBeenCalledTimes(1));
      expect(mockRestoreFromMnemonic).toHaveBeenCalledWith({
        mnemonic: mnemonic1,
        password: password,
        derivationPathTemplate: "44'/1729'/?'/0'",
        derivationPath: "m/44'/1729'/0'/0'/0'",
        label: "Account",
        curve: "ed25519",
        isVerified: true,
      });
    });
  });

  describe("adding new account mode", () => {
    const store = makeStore();
    const mockRestoreFromMnemonic = vi.fn();

    beforeEach(() => {
      vi.mocked(useRestoreFromMnemonic).mockReturnValue(mockRestoreFromMnemonic);
      vi.mocked(generate24WordMnemonic).mockResolvedValue(mnemonic1);
    });

    it.each(["new_mnemonic", "add_account"] as const)(
      "doesn't render advanced section",
      async mode => {
        await renderInModal(<SetupPassword mode={mode} />);

        if (mode === "new_mnemonic") {
          await waitFor(() => expect(screen.getByTestId("advanced-section")).toBeVisible());
        } else {
          expect(screen.queryByTestId("advanced-section")).not.toBeInTheDocument();
        }
      }
    );

    it("calls restoreFromMnemonic with predefined mnemonic for new_mnemonic mode", async () => {
      const user = userEvent.setup();

      await renderInModal(<SetupPassword mode="new_mnemonic" />, store);

      const passwordInput = screen.getByLabelText("Set password");
      const passwordConfirmationInput = screen.getByLabelText("Confirm password");

      await act(() => user.type(passwordInput, password));
      await act(() => user.type(passwordConfirmationInput, password));

      const submitButton = screen.getByRole("button", { name: "Create account" });

      await act(() => user.click(submitButton));

      await waitFor(() => expect(mockRestoreFromMnemonic).toHaveBeenCalledTimes(1));
      expect(mockRestoreFromMnemonic).toHaveBeenCalledWith({
        mnemonic: mnemonic1,
        password,
        derivationPath: "44'/1729'/?'/0'",
        derivationPathTemplate: "44'/1729'/?'/0'",
        label: "Account",
        curve: "ed25519",
        isVerified: false,
      });
    });

    it("calls restoreFromMnemonic with predefined mnemonic for add_account mode", async () => {
      vi.mocked(useIsPasswordSet).mockReturnValue(true);
      const user = userEvent.setup();

      await renderInModal(<SetupPassword mode="add_account" />, store);

      const passwordInput = screen.getByLabelText("Password");

      await act(() => user.type(passwordInput, password));

      const submitButton = screen.getByRole("button", { name: "Add account" });

      await act(() => user.click(submitButton));

      await waitFor(() => expect(mockRestoreFromMnemonic).toHaveBeenCalledTimes(1));
      expect(mockRestoreFromMnemonic).toHaveBeenCalledWith({
        mnemonic: mnemonic1,
        password,
        derivationPath: "44'/1729'/?'/0'",
        derivationPathTemplate: "44'/1729'/?'/0'",
        label: "Account",
        curve: "ed25519",
        isVerified: false,
      });
    });
  });

  describe("verification mode", () => {
    it("renders the verification screen", async () => {
      vi.mocked(useIsPasswordSet).mockReturnValue(true);
      const { openWith } = dynamicModalContextMock;
      const user = userEvent.setup();

      await renderInModal(<SetupPassword mode="verification" />);

      const passwordInput = screen.getByLabelText("Password");

      await act(() => user.type(passwordInput, password));

      const submitButton = screen.getByRole("button", { name: "Confirm" });

      await act(() => user.click(submitButton));

      expect(openWith).toHaveBeenCalledWith(<ImportantNoticeModal mnemonic={mnemonic1} />, {
        size: "xl",
      });
    });
  });
});

import { WrongPasswordError } from "@maroni/crypto";

import { LockScreen, type LockScreenProps, type LockScreenState } from "./LockScreen";
import { act, render, screen, userEvent, waitFor } from "../mocks/testUtils";

const STRONG = "Chosen password 42!";

const renderScreen = (state: LockScreenState, handlers: Partial<LockScreenProps> = {}) => {
  const props: LockScreenProps = {
    state,
    onUnlock: vi.fn(() => Promise.resolve()),
    onChoose: vi.fn(() => Promise.resolve()),
    onOffboard: vi.fn(),
    onTryAgain: vi.fn(),
    ...handlers,
  };
  const view = render(<LockScreen {...props} />);
  const show = (next: LockScreenState) => view.rerender(<LockScreen {...props} state={next} />);
  return { ...props, show };
};

describe("<LockScreen />", () => {
  it("puts the focus back on the field when the opening ends in a failure", () => {
    const { show } = renderScreen({
      status: "opening",
      form: "unlock",
      encrypting: true,
      notice: null,
    });
    const field = screen.getByLabelText("Password");
    expect(field).toBeDisabled();
    expect(field).not.toHaveFocus();

    show({ status: "failed", reason: "conversion", form: "unlock", encrypting: true });

    expect(field).toBeEnabled();
    expect(field).toHaveFocus();
  });

  it("puts the focus back on the field after a wrong password sent with the button", async () => {
    const user = userEvent.setup();
    renderScreen(
      { status: "locked", notice: null },
      { onUnlock: () => Promise.reject(new WrongPasswordError(null, Date.now())) }
    );
    const field = screen.getByLabelText("Password");
    await act(() => user.type(field, "not the password"));

    await act(() => user.click(screen.getByRole("button", { name: "Unlock" })));

    await waitFor(() => expect(field).toHaveAccessibleDescription("Wrong password."));
    expect(field).toHaveFocus();
  });

  it("tries a failed encryption of an earlier wallet again as that, saying so", async () => {
    const user = userEvent.setup();
    // The try runs until the test ends.
    renderScreen(
      { status: "failed", reason: "conversion", form: "unlock", encrypting: true },
      { onUnlock: () => new Promise<void>(() => {}) }
    );

    expect(
      screen.getByText(
        "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it."
      )
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Maroni couldn't encrypt your wallet. Nothing was removed. Try again."
    );

    await act(() => user.type(screen.getByLabelText("Password"), "the password{Enter}"));

    expect(await screen.findByRole("button", { name: /Encrypting your wallet…/ })).toBeDisabled();
  });

  it("asks for the password of a locked wallet, in a field that has the focus", () => {
    renderScreen({ status: "locked", notice: null });

    expect(screen.getByRole("heading", { name: "Unlock Maroni" })).toBeVisible();
    expect(screen.getByText("Enter your password to open your wallet.")).toBeVisible();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Unlock" })).toBeDisabled();
    expect(screen.getByText("Forgot your password?")).toBeVisible();
    expect(screen.getByTestId("maroni-logo")).toBeInTheDocument();
  });

  it("unlocks with Enter", async () => {
    const user = userEvent.setup();
    const { onUnlock } = renderScreen({ status: "locked", notice: null });

    await act(() => user.type(screen.getByLabelText("Password"), "the password{Enter}"));

    await waitFor(() => expect(onUnlock).toHaveBeenCalledWith("the password"));
  });

  it("says a wrong password at the field, and takes it away once the password is edited", async () => {
    const user = userEvent.setup();
    renderScreen(
      { status: "locked", notice: null },
      { onUnlock: () => Promise.reject(new WrongPasswordError(null, Date.now())) }
    );
    const field = screen.getByLabelText("Password");

    await act(() => user.type(field, "not the password{Enter}"));

    await waitFor(() => expect(field).toHaveAccessibleDescription("Wrong password."));
    expect(field).toBeInvalid();
    expect(field).toHaveValue("not the password");
    await act(() => user.type(field, "!"));
    expect(field).not.toHaveAccessibleDescription();
  });

  it.each([
    ["restored", "Your backup is restored. Unlock it with its password."],
    ["idle", "Maroni locked after 15 minutes without use."],
    ["system", "Maroni locked when your computer went to sleep or was locked."],
  ] as const)("says why it locked (%s) in place of its usual line", (notice, line) => {
    renderScreen({ status: "locked", notice });

    expect(screen.getByText(line)).toBeVisible();
    expect(screen.queryByText("Enter your password to open your wallet.")).not.toBeInTheDocument();
  });

  it("keeps saying why it locked while the wallet opens", () => {
    renderScreen({ status: "opening", form: "unlock", encrypting: false, notice: "idle" });

    expect(screen.getByText("Maroni locked after 15 minutes without use.")).toBeVisible();
  });

  it("waits while the wallet opens, saying so on the button", () => {
    renderScreen({ status: "opening", form: "unlock", encrypting: false, notice: null });

    expect(screen.getByRole("button", { name: /Unlocking…/ })).toBeDisabled();
    expect(screen.getByLabelText("Password")).toBeDisabled();
  });

  it("asks for the password of an earlier version's wallet, to encrypt it", () => {
    renderScreen({ status: "earlier", hasPassword: true });

    expect(screen.getByRole("heading", { name: "Unlock Maroni" })).toBeVisible();
    expect(
      screen.getByText(
        "Maroni now encrypts your whole wallet on this computer. Enter your password to encrypt it and open it."
      )
    ).toBeVisible();
  });

  it("says it is encrypting while an earlier wallet is converted", () => {
    renderScreen({ status: "opening", form: "unlock", encrypting: true, notice: null });

    expect(screen.getByRole("button", { name: /Encrypting your wallet…/ })).toBeDisabled();
  });

  it("has a password chosen for an earlier wallet without one, by the rules of a new password", async () => {
    const user = userEvent.setup();
    const { onChoose } = renderScreen({ status: "earlier", hasPassword: false });

    expect(screen.getByRole("heading", { name: "Choose a password" })).toBeVisible();
    expect(
      screen.getByText(
        "Maroni now encrypts your whole wallet on this computer and opens it with a password. Your wallet has no password yet because it has only Ledger or social accounts."
      )
    ).toBeVisible();
    const password = screen.getByLabelText("Password");
    expect(password).toHaveFocus();

    await act(() => user.type(password, "weak"));
    await act(() => user.type(screen.getByLabelText("Confirm Password"), "weak"));
    expect(screen.getByRole("button", { name: "Encrypt and open" })).toBeDisabled();

    await act(() => user.clear(password));
    await act(() => user.type(password, STRONG));
    await act(() => user.clear(screen.getByLabelText("Confirm Password")));
    await act(() => user.type(screen.getByLabelText("Confirm Password"), `${STRONG}{Enter}`));

    await waitFor(() => expect(onChoose).toHaveBeenCalledWith(STRONG));
  });

  it.each([
    ["conversion", "Maroni couldn't encrypt your wallet. Nothing was removed. Try again."],
    [
      "storage",
      "Maroni couldn't write your wallet to this computer's storage. Nothing was removed. Try again.",
    ],
  ] as const)("says that the %s failed, and lets the person try again", (reason, message) => {
    renderScreen({ status: "failed", reason, form: "unlock", encrypting: false });

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Password")).toBeEnabled();
    expect(screen.getByRole("heading", { name: "Unlock Maroni" })).toBeVisible();
  });

  it("offers to try again or off-board when storage could not be read", async () => {
    const user = userEvent.setup();
    const { onTryAgain, onOffboard } = renderScreen({
      status: "failed",
      reason: "storage",
      form: null,
      encrypting: false,
    });

    expect(
      screen.getByRole("heading", { name: "Maroni can't read this wallet right now" })
    ).toBeVisible();
    await act(() => user.click(screen.getByRole("button", { name: "Try again" })));
    await act(() => user.click(screen.getByRole("button", { name: "Off-board" })));

    expect(onTryAgain).toHaveBeenCalledTimes(1);
    expect(onOffboard).toHaveBeenCalledTimes(1);
  });

  it.each([
    { status: "unreadable" } as const,
    { status: "failed", reason: "unreadableRecord" } as const,
  ])("offers only Off-board for a wallet that cannot be read ($status)", async state => {
    const user = userEvent.setup();
    const { onOffboard } = renderScreen(state);

    expect(screen.getByRole("heading", { name: "Maroni can't open this wallet" })).toBeVisible();
    expect(
      screen.getByText(
        "The wallet stored on this computer can't be read. To start again, off-board, then restore your backup file or import your seed phrases."
      )
    ).toBeVisible();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    await act(() => user.click(screen.getByRole("button", { name: "Off-board" })));
    expect(onOffboard).toHaveBeenCalledTimes(1);
  });

  it("opens Off-board from the way out under the form", async () => {
    const user = userEvent.setup();
    const { onOffboard } = renderScreen({ status: "locked", notice: null });

    await act(() => user.click(screen.getByRole("button", { name: "Off-board" })));

    expect(onOffboard).toHaveBeenCalledTimes(1);
  });
});

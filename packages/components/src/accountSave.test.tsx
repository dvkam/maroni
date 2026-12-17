import { AccountSaveRecovery, retryAccountSave } from "./accountSave";
import { act, render, screen, userEvent, waitFor } from "./testUtils";
import styles from "./ui/styles/ui.module.css";

const LEAVE_OUTCOME = "Maroni reloads and goes back to the welcome screen.";

it("holds success until the existing account is saved, and retries only persistence", async () => {
  const user = userEvent.setup();
  const leave = vi.fn<() => void>();
  render(<AccountSaveRecovery onLeave={leave} />);
  let finishSave!: () => void;
  const saved = new Promise<void>(resolve => {
    finishSave = resolve;
  });
  const save = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error("Full"))
    .mockReturnValue(saved);
  const success = vi.fn<() => void>();
  let submission!: Promise<void>;
  act(() => {
    submission = retryAccountSave(save, { leaveOutcome: LEAVE_OUTCOME }).then(success);
  });
  expect(await screen.findByText("Account not saved")).toBeVisible();
  expect(success).not.toHaveBeenCalled();
  await user.keyboard("{Escape}");
  expect(screen.getByText("Account not saved")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Leave without saving" }));
  expect(leave).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Reload without saving" })).toBeVisible();
  const retryButton = screen.getByRole("button", { name: "Retry saving account" });
  await user.click(retryButton);
  expect(retryButton).toBeDisabled();
  expect(screen.getByText("Account not saved")).toBeVisible();
  expect(success).not.toHaveBeenCalled();
  await user.click(retryButton);
  await act(async () => {
    finishSave();
    await submission;
  });
  expect(save).toHaveBeenCalledTimes(2);
  expect(success).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText("Account not saved")).not.toBeInTheDocument());
});

it("says what a failed save means, makes Retry the main action and names what leaving does", async () => {
  const user = userEvent.setup();
  const leave = vi.fn<() => void>();
  render(<AccountSaveRecovery onLeave={leave} />);
  const save = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error("Full"))
    .mockResolvedValue();
  let submission!: Promise<void>;
  act(() => {
    submission = retryAccountSave(save, { leaveOutcome: LEAVE_OUTCOME });
  });
  expect(
    await screen.findByText(
      "Maroni could not save this account on this device, so it would be gone the next time you open Maroni. Try saving again. If it keeps failing, leave without saving and add the account again later."
    )
  ).toBeVisible();
  expect(screen.queryByText(LEAVE_OUTCOME)).not.toBeInTheDocument();
  const retryButton = screen.getByRole("button", { name: "Retry saving account" });
  const leaveButton = screen.getByRole("button", { name: "Leave without saving" });
  expect(retryButton).toHaveClass(styles["buttonVariant_primary"] ?? "missing primary class");
  expect(leaveButton).toHaveClass(styles["buttonVariant_tertiary"] ?? "missing tertiary class");

  await user.click(leaveButton);
  expect(screen.getByText(LEAVE_OUTCOME)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Reload without saving" }));
  expect(leave).toHaveBeenCalledTimes(1);
  // This page did not reload: the submission is still pending until a retry saves it.
  await user.click(retryButton);
  await act(async () => submission);
});

it("does not offer retry when a retry cannot succeed, and hands the error to the submission", async () => {
  render(<AccountSaveRecovery onLeave={vi.fn<() => void>()} />);
  const error = new Error("The wallet could not be opened.");
  const save = vi.fn<() => Promise<void>>().mockRejectedValue(error);
  await act(async () => {
    await expect(
      retryAccountSave(save, { mayRetry: () => false, leaveOutcome: LEAVE_OUTCOME })
    ).rejects.toBe(error);
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Account not saved")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry saving account" })).not.toBeInTheDocument();
});

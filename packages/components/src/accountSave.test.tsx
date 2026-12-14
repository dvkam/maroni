import { AccountSaveRecovery, retryAccountSave } from "./accountSave";
import { act, render, screen, userEvent, waitFor } from "./testUtils";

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
    submission = retryAccountSave(save).then(success);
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

it("does not offer retry after the wallet is superseded", async () => {
  const error = new Error("Superseded");
  await expect(
    retryAccountSave(vi.fn<() => Promise<void>>().mockRejectedValue(error), () => false)
  ).rejects.toBe(error);
});

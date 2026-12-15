import { AccountSaveRecovery } from "@maroni/components";

import { confirmAccountSave } from "./saveAccount";
import { act, render, screen } from "../mocks/testUtils";

const vault = vi.hoisted(() => ({
  confirmAccountSave: vi.fn<() => Promise<void>>(),
  mayRetryAccountSave: vi.fn<() => boolean>(),
  getState: vi.fn<() => { status: string }>(),
}));
vi.mock("./appVault", () => ({ vault }));

it("hands a save that no retry can finish to the form, without the dialog", async () => {
  const error = new Error("The new wallet could not be opened.");
  vault.confirmAccountSave.mockRejectedValue(error);
  vault.mayRetryAccountSave.mockReturnValue(false);
  vault.getState.mockReturnValue({ status: "failed" });
  render(<AccountSaveRecovery onLeave={vi.fn<() => void>()} />);

  await act(async () => {
    await expect(confirmAccountSave()).rejects.toBe(error);
  });

  expect(vault.confirmAccountSave).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Account not saved")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry saving account" })).not.toBeInTheDocument();
});

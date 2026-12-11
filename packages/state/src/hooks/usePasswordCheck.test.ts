import { PasswordWaitError, WrongPasswordError } from "@maroni/crypto";
import { CustomError } from "@maroni/utils";

import { useAsyncActionHandler } from "./useAsyncActionHandler";
import { usePasswordCheck } from "./usePasswordCheck";
import { act, mockToast, renderHook } from "../testUtils";

const NOW = Date.parse("2026-01-01T10:00:00.000Z");

// A submission as the app runs it: the password check inside the action handler.
const fixture = () => {
  const view = renderHook(() => ({ check: usePasswordCheck(), action: useAsyncActionHandler() }));
  const submit = async (submission: () => Promise<unknown>) =>
    act(async () =>
      view.result.current.action.handleAsyncAction(async () => {
        await view.result.current.check.run(submission);
        return "the rest of the submission";
      })
    );
  return { view, submit };
};

describe("usePasswordCheck", () => {
  it.each<[string, WrongPasswordError | PasswordWaitError, string]>([
    ["a wrong password", new WrongPasswordError(null, NOW), "Wrong password."],
    [
      "a wrong password that starts a wait",
      new WrongPasswordError(NOW + 60_000, NOW),
      "Wrong password. Too many attempts. Try again in 1 minute.",
    ],
    [
      "a refusal during a wait",
      new PasswordWaitError(NOW + 30_000, NOW),
      "Too many attempts. Try again in 30 seconds. The password was not checked.",
    ],
  ])(
    "keeps %s for the field, with no notice and nothing in the error log",
    async (_, error, message) => {
      const { view, submit } = fixture();

      const result = await submit(async () => Promise.reject(error));

      expect(result).toBeUndefined();
      expect(view.result.current.check.error).toBe(message);
      expect(mockToast).not.toHaveBeenCalled();
      expect(view.store.getState().errors).toEqual([]);
    }
  );

  it("leaves any other failure to the notice and the error log", async () => {
    const { view, submit } = fixture();

    await submit(async () => Promise.reject(new CustomError("Missing seedphrase")));

    expect(view.result.current.check.error).toBeNull();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ status: "error", description: "Missing seedphrase" })
    );
    expect(view.store.getState().errors).toEqual([
      expect.objectContaining({ description: "Missing seedphrase" }),
    ]);
  });

  it("forgets the error when cleared, and when the password is submitted again", async () => {
    const { view, submit } = fixture();

    await submit(async () => Promise.reject(new WrongPasswordError(null, NOW)));
    act(() => view.result.current.check.clear());
    expect(view.result.current.check.error).toBeNull();

    await submit(async () => Promise.reject(new WrongPasswordError(null, NOW)));
    expect(view.result.current.check.error).toBe("Wrong password.");
    await submit(async () => Promise.resolve("the secret"));
    expect(view.result.current.check.error).toBeNull();
  });

  it("returns what the submission returns", async () => {
    const view = renderHook(() => usePasswordCheck());

    await expect(
      act(async () => view.result.current.run(async () => Promise.resolve("the secret")))
    ).resolves.toBe("the secret");
  });
});

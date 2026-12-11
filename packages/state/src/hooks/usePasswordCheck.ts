import { PasswordWaitError, WrongPasswordError } from "@maroni/crypto";
import { useState } from "react";

import { markErrorAsShown } from "./useAsyncActionHandler";

/** Runs the part of a submission that checks the password the user typed. */
export type CheckPassword = <T>(submission: () => Promise<T>) => Promise<T>;

export type PasswordCheck = {
  /**
   * What the last submission said about the password: that it was wrong, or that it was not
   * checked because a wait is running. Null when it said nothing. The password field shows it.
   */
  readonly error: string | null;
  /**
   * Runs the part of a submission that checks the password. A wrong password, or a refusal during
   * a wait, becomes `error` and is thrown on, so the rest of the submission does not run; the
   * action handler around it then shows no notice and logs nothing. Any other error passes
   * through untouched and is shown as a notice as before.
   */
  readonly run: CheckPassword;
  /** Takes `error` away. The password field calls it when the password is edited. */
  readonly clear: () => void;
};

/** The errors that are about the password itself rather than about what it was used for. */
export const isPasswordError = (error: unknown): error is WrongPasswordError | PasswordWaitError =>
  error instanceof WrongPasswordError || error instanceof PasswordWaitError;

/**
 * Connects a password field with the submission that checks its password, so that a wrong
 * password or a wait is said at the field, and only there. A wrong password is an expected
 * outcome rather than a failure of the app, so it is neither a notice nor an entry in the error
 * log. The component that shows the password field calls this hook, gives the result to the
 * field, and runs the password check of its submission through `run`.
 */
export const usePasswordCheck = (): PasswordCheck => {
  const [error, setError] = useState<string | null>(null);

  const run: CheckPassword = async submission => {
    setError(null);
    try {
      return await submission();
    } catch (thrown) {
      if (isPasswordError(thrown)) {
        setError(thrown.message);
        markErrorAsShown(thrown);
      }
      throw thrown;
    }
  };

  return { error, run, clear: () => setError(null) };
};

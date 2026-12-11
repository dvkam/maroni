import { DECRYPTION_ERROR, PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";

import { clearStorage } from "./session";
import { withPasswordAttempt } from "../utils/passwordAttempts";

describe("clearStorage", () => {
  it("forgets the count of wrong passwords along with the wallet", async () => {
    await expect(
      withPasswordAttempt(async () => Promise.reject(new Error(DECRYPTION_ERROR)))
    ).rejects.toThrow("Wrong password.");
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).not.toBeNull();

    clearStorage();

    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBeNull();
  });
});

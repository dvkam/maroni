import { App } from "./App";
import { render, screen } from "../../testUtils";

const lockScreen = () => screen.queryByRole("heading", { name: "Welcome back!" });

describe("<App /> in a tab that is not unlocked", () => {
  it("shows the welcome screen for a key that a failed first save left without accounts", () => {
    localStorage.setItem(
      "maroni:nonce:v1",
      "wrapped key of a wallet whose accounts were not saved"
    );
    localStorage.setItem("maroni:persist:v1:root", "root record of that wallet");

    render(<App />);

    expect(screen.getByTestId("welcome-view")).toBeVisible();
    expect(lockScreen()).not.toBeInTheDocument();
    // The key stays: another tab may be about to save the accounts it belongs to.
    expect(localStorage.getItem("maroni:nonce:v1")).toBe(
      "wrapped key of a wallet whose accounts were not saved"
    );
  });

  it.each([
    ["maroni:nonce:v1", "maroni:persist:v1:accounts"],
    ["maroni:nonce:v1", "persist:accounts"],
    ["user_requirements_nonce", "persist:accounts"],
  ])("shows the lock screen for a key in %s with accounts in %s", (keyName, accountsName) => {
    localStorage.setItem(keyName, "stored key");
    localStorage.setItem(accountsName, "{}");

    render(<App />);

    expect(lockScreen()).toBeVisible();
    expect(screen.queryByTestId("welcome-view")).not.toBeInTheDocument();
  });

  it("shows the welcome screen when nothing is stored", () => {
    render(<App />);

    expect(screen.getByTestId("welcome-view")).toBeVisible();
  });
});

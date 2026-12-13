import { makeStore } from "@maroni/state";

import { ChoosePassword } from "./ChoosePassword";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";
import { vault } from "../../../vault/appVault";

// Making the new wallet's key wraps it twice in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 30_000 });

const CHOSEN = "Chosen password 42!";

describe("<ChoosePassword />", () => {
  it("sets up a new wallet's password before a Ledger is connected, storing nothing yet", async () => {
    const user = userEvent.setup();
    const goToStep = vi.fn();
    render(<ChoosePassword closeModal={vi.fn()} goToStep={goToStep} next={{ type: "ledger" }} />, {
      store: makeStore(),
    });

    expect(screen.getByRole("heading", { name: "Choose a Password" })).toBeVisible();
    expect(
      screen.getByText(
        "Maroni asks for this password each time it opens. Your Ledger or social account still signs on the device or with a sign-in."
      )
    ).toBeVisible();
    expect(vault.getState()).toEqual({ status: "empty", passwordChosen: false });

    await act(() => user.type(screen.getByLabelText("Password"), CHOSEN));
    await act(() => user.type(screen.getByLabelText("Confirm Password"), CHOSEN));
    await act(() => user.click(screen.getByRole("button", { name: "Submit" })));

    await waitFor(() =>
      expect(goToStep).toHaveBeenCalledWith({ type: "nameAccount", account: { type: "ledger" } })
    );
    expect(vault.getState()).toEqual({ status: "empty", passwordChosen: true });
    // Nothing is stored before the first account: an onboarding left here leaves no records.
    expect(localStorage.getItem("maroni:desktop:v1:accounts")).toBeNull();
    expect(localStorage.getItem("maroni:desktop:v1:root")).toBeNull();
  });
});

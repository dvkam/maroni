import { type UmamiUi, installUmamiUi } from "@maroni/components";
import { labsActions, makeStore, networksActions } from "@maroni/state";
import { SHADOWNET } from "@maroni/tezos";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { render } from "../../testUtils";
import { LabsMenu } from "../Menu/LabsMenu/LabsMenu";
import { TzelVaultGate } from "./TzelVaultGate";

describe("TzelVaultGate & LabsMenu (window.umamiApi)", () => {
  it("renders nothing when Labs is disabled or when on Mainnet", () => {
    const store = makeStore();
    render(<TzelVaultGate />, { store });
    expect(screen.queryByTestId("tzel-vault-card")).toBeNull();

    // Even if enabled on Mainnet, stays hidden
    store.dispatch(labsActions.setTzelEnabled(true));
    expect(screen.queryByTestId("tzel-vault-card")).toBeNull();
  });

  it("lazy-loads Private PQ Vault on Shadownet when toggled via LabsMenu and exposes window.umamiApi controls", async () => {
    installUmamiUi(window);
    const ui = (window as Window & { umamiApi?: UmamiUi }).umamiApi!;
    const store = makeStore();
    store.dispatch(networksActions.setCurrent(SHADOWNET));

    render(
      <>
        <LabsMenu />
        <TzelVaultGate />
      </>,
      { store }
    );

    expect(screen.queryByTestId("tzel-vault-card")).toBeNull();

    const toggleControl = ui
      .list()
      .find(item => item.label === "Toggle TzEL Labs (Shadownet Only)");
    expect(toggleControl).toBeDefined();

    const toggleEl = document.querySelector(ui.target(toggleControl!.id)!)!;
    fireEvent.click(toggleEl);

    await waitFor(() => {
      expect(screen.getByTestId("tzel-vault-card")).toBeTruthy();
    });

    // Vault starts locked until passphrase is set
    const lockedControls = ui.list().map(item => item.label);
    expect(lockedControls).toContain("TzEL Vault Passphrase");
    expect(lockedControls).toContain("Unlock TzEL Vault");

    fireEvent.change(screen.getByTestId("tzel-vault-passphrase"), {
      target: { value: "shadownet-test-pass" },
    });
    fireEvent.click(screen.getByTestId("tzel-vault-unlock"));

    await waitFor(
      () => {
        expect(screen.getByTestId("tzel-active-address")).toBeTruthy();
      },
      { timeout: 10_000 }
    );

    expect(store.getState().labs.tzelEncryptedSeed).not.toBeNull();

    const vaultControls = ui.list().map(item => item.label);
    expect(vaultControls).toContain("TzEL Amount Input");
    expect(vaultControls).toContain("Submit TzEL Shield");
    expect(vaultControls).toContain("TzEL Private Send Tab");
    expect(vaultControls).toContain("TzEL Unshield Tab");
  });
});

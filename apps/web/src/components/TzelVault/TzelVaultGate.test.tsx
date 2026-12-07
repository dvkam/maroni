import { type UmamiUi, installUmamiUi } from "@maroni/components";
import { labsActions, makeStore, networksActions } from "@maroni/state";
import { MAINNET, SHADOWNET } from "@maroni/tezos";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { render } from "../../testUtils";
import { LabsMenu } from "../Menu/LabsMenu/LabsMenu";
import { TzelVaultGate } from "./TzelVaultGate";

const statusFile = (name: string, value: unknown) => {
  const file = new File([JSON.stringify(value)], name, { type: "application/json" });
  Object.defineProperty(file, "text", { value: () => Promise.resolve(JSON.stringify(value)) });
  return file;
};

describe("TzelVaultGate", () => {
  it.each([
    MAINNET,
    { ...SHADOWNET, rpcUrl: MAINNET.rpcUrl },
    { ...SHADOWNET, tzktApiUrl: MAINNET.tzktApiUrl },
  ])("hides watch wallet on noncanonical networks even with Labs on", network => {
    const store = makeStore();
    store.dispatch(networksActions.setCurrent(network));
    store.dispatch(labsActions.setTzelEnabled(true));
    render(<TzelVaultGate />, { store });
    expect(screen.queryByTestId("tzel-vault-card")).toBeNull();
  });

  it("loads a watch-only panel via Labs and imports local status without signing controls", async () => {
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
    const toggle = ui.list().find(item => item.label === "Toggle TzEL Labs (Shadownet Only)");
    expect(toggle).toBeDefined();
    fireEvent.click(document.querySelector(ui.target(toggle!.id)!)!);

    const input = await screen.findByLabelText("Watch-wallet status file");
    fireEvent.change(input, {
      target: {
        files: [
          statusFile("watch-status.json", {
            mode: "view",
            scanned: 30,
            tracked: 1,
            incoming_total: 250_000,
            outgoing_total: 0,
            spend_status: "unavailable_without_spend_key",
            notes: [{ index: 14, addr_index: 0, cm: "12".repeat(32), value: 250_000, memo: "" }],
          }),
        ],
      },
    });
    expect(await screen.findByRole("heading", { name: "Incoming total" })).toBeVisible();
    expect(screen.getAllByText("0.25 XTZ")).toHaveLength(2);
    expect(screen.getByText(/including any you may have spent/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /sign|send|unshield|shield|unlock/i })).toBeNull();

    fireEvent.change(input, {
      target: { files: [statusFile("private-wallet.json", { seed: "private" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Choose a sanitized TzEL view status"
    );
    expect(screen.queryByRole("heading", { name: "Incoming total" })).toBeNull();
  });
});

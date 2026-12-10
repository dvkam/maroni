import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type TzelNativeBridge, type TzelNativeStatus } from "../../tzelNative";
import TzelWallet from "./TzelVaultLazy";

vi.mock("./TzelDeposit", () => ({ TzelDeposit: () => null }));

const bridgeWith = (state: TzelNativeStatus): TzelNativeBridge => ({
  status: vi.fn().mockResolvedValue(state),
  initialize: vi.fn().mockResolvedValue(state),
  receive: vi.fn(),
  sync: vi.fn().mockResolvedValue(state),
  shield: vi.fn(),
  prepareDeposit: vi.fn(),
  exportViewStatus: vi.fn(),
  exportViewMaterial: vi.fn().mockResolvedValue(undefined),
  clearLocalWallet: vi.fn().mockResolvedValue(true),
  send: vi.fn().mockResolvedValue({ state: "pending", submissionId: "sub-test" }),
  unshield: vi.fn(),
  submissionStatus: vi.fn().mockResolvedValue({ state: "submitted", submissionId: "sub-test" }),
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("desktop TzEL wallet", () => {
  it("shows setup instructions and a view-only option without a native wallet", () => {
    render(<TzelWallet />);
    expect(screen.getByText(/native TzEL wallet is unavailable/)).toBeVisible();
    expect(screen.getByText("Open a watch-wallet snapshot")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Review transaction" })).toBeNull();
  });

  it("exposes only the watch view when the native wallet is view-only", async () => {
    vi.stubGlobal("tzelWallet", bridgeWith({ state: "view-only" }));
    render(<TzelWallet />);
    expect(await screen.findByLabelText("Watch-wallet status file")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Review transaction" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sync native wallet" })).toBeNull();
  });

  it("keeps recovery controls available when the operator cannot accept submissions", async () => {
    vi.stubGlobal("tzelWallet", bridgeWith({ state: "ready", submissionAvailable: false }));
    render(<TzelWallet />);
    expect(
      await screen.findByText(
        "Deposits and private transactions require a verified Shadownet operator and transaction path."
      )
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Create receiving address" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Review transaction" })).toBeNull();
  });

  it("warns that there is no spend-key backup before displaying a receiving address", async () => {
    const paymentAddress = {
      d_j: "12".repeat(32),
      auth_root: "34".repeat(32),
      auth_pub_seed: "56".repeat(32),
      nk_tag: "78".repeat(32),
      ek_d: "90".repeat(1184),
      ek_v: "ab".repeat(1184),
    };
    const bridge = bridgeWith({ state: "ready", submissionAvailable: false });
    bridge.receive = vi.fn().mockResolvedValue({ index: 0, address: paymentAddress });
    vi.stubGlobal("tzelWallet", bridge);

    render(<TzelWallet />);

    const warning = await screen.findByTestId("tzel-no-spend-backup-warning");
    expect(warning).toBeVisible();
    expect(warning).toHaveTextContent(/no spend-key backup/i);
    expect(warning).toHaveTextContent(/device loss or offboarding/i);
    expect(warning).toHaveTextContent(/unrecoverable/i);

    fireEvent.click(screen.getByRole("button", { name: "Create receiving address" }));

    const addressInput = await screen.findByLabelText("Receiving address JSON");
    expect(addressInput).toHaveValue(JSON.stringify(paymentAddress));
    expect(
      warning.compareDocumentPosition(addressInput) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("sends upstream payment address JSON to the native wallet and follows the submission", async () => {
    const bridge = bridgeWith({ state: "ready", submissionAvailable: true });
    vi.stubGlobal("tzelWallet", bridge);
    const recipient = {
      d_j: "12".repeat(32),
      auth_root: "34".repeat(32),
      auth_pub_seed: "56".repeat(32),
      nk_tag: "78".repeat(32),
      ek_d: "90".repeat(1184),
      ek_v: "ab".repeat(1184),
    };
    render(<TzelWallet />);
    fireEvent.click(await screen.findByText("View on another device"));
    fireEvent.click(screen.getByRole("button", { name: "Export viewing keys" }));
    await waitFor(() => expect(bridge.exportViewMaterial).toHaveBeenCalledOnce());
    fireEvent.change(await screen.findByLabelText("Recipient payment address JSON"), {
      target: { value: JSON.stringify(recipient) },
    });
    fireEvent.change(screen.getByLabelText("Amount in XTZ"), { target: { value: "0.25" } });
    fireEvent.click(screen.getByRole("button", { name: "Review transaction" }));

    await waitFor(() =>
      expect(bridge.send).toHaveBeenCalledWith({ recipient, amountMutez: "250000" })
    );
    expect(await screen.findByText("Submission status: pending")).toBeVisible();
    expect(screen.getByRole("button", { name: "Review transaction" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Check submission" }));
    expect(await screen.findByText("Submission status: submitted")).toBeVisible();
  });
});

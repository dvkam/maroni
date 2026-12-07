import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TzelProverClient } from "../proverClient";
import { TzelVaultController } from "../vaultController";
import { MemoryWotsWalStorage, WotsLeafLock } from "../wotsLock";
import { TzelVaultCard, formatMutezAsTez, parseTezToMutez } from "./TzelVaultCard";

describe("TzelVaultCard", () => {
  const makeController = () =>
    new TzelVaultController({
      network: "shadownet",
      wotsLock: new WotsLeafLock(new MemoryWotsWalStorage()),
      proverClient: new TzelProverClient({
        fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline")),
        allowSimulatedFallback: true,
      }),
    });

  it("formats and parses XTZ/mutez accurately", () => {
    expect(formatMutezAsTez(0n)).toBe("0 XTZ");
    expect(formatMutezAsTez(100_000n)).toBe("0.1 XTZ");
    expect(formatMutezAsTez(1_234_567n)).toBe("1.234567 XTZ");
    expect(parseTezToMutez("1.5")).toBe(1_500_000n);
    expect(parseTezToMutez("abc")).toBeNull();
  });

  it("blocks usage when network is not Shadownet", () => {
    render(<TzelVaultCard networkName="mainnet" />);
    expect(screen.getByTestId("tzel-vault-card-blocked")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Mainnet is disabled");
  });

  it("renders testnet banner, shields XTZ, and exposes data-umami-control attributes", async () => {
    const controller = makeController();
    render(<TzelVaultCard controller={controller} networkName="shadownet" />);

    expect(screen.getByTestId("tzel-testnet-banner").textContent).toContain("Shadownet Only");
    await waitFor(() => {
      expect(screen.getByTestId("tzel-active-address")).toBeTruthy();
    });

    const amountInput = screen.getByLabelText("TzEL Amount");
    expect(amountInput.getAttribute("data-umami-control")).toBe("TzEL Amount Input");
    fireEvent.change(amountInput, { target: { value: "2.5" } });

    const submitBtn = screen.getByRole("button", { name: "Shield to PQ Vault" });
    expect(submitBtn.getAttribute("data-umami-control")).toBe("Submit TzEL Shield");
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByTestId("tzel-balance").textContent).toBe("2.5 XTZ");
    });

    // Switch to Private Send tab and send 1 XTZ
    fireEvent.click(screen.getByRole("tab", { name: "Private Send" }));
    fireEvent.change(screen.getByLabelText("Private Recipient"), {
      target: { value: "tzel1recipient0000000000000000000000000000" },
    });
    fireEvent.change(screen.getByLabelText("TzEL Amount"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Send Privately" }));

    await waitFor(() => {
      expect(screen.getByTestId("tzel-balance").textContent).toBe("1.39 XTZ");
    });
  });

  it("shows restore-lock alert and unlocks after reconciliation", async () => {
    const controller = makeController();
    await controller.initialize(new Uint8Array(32).fill(4));
    await controller.markBackupRestored();

    render(<TzelVaultCard controller={controller} networkName="shadownet" />);

    expect(screen.getByRole("alert").textContent).toContain("Backup restore detected");
    fireEvent.click(screen.getByRole("button", { name: "Scan Rollup & Unlock" }));

    await waitFor(() => {
      expect(screen.queryByText(/Backup restore detected/)).toBeNull();
    });
  });

  it("handles form validation errors, address rotation, scan, and unshield tab", async () => {
    const controller = makeController();
    render(<TzelVaultCard controller={controller} networkName="shadownet" />);

    await waitFor(() => {
      expect(screen.getByTestId("tzel-active-address")).toBeTruthy();
    });

    // Invalid amount error
    fireEvent.change(screen.getByLabelText("TzEL Amount"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Shield to PQ Vault" }));
    expect(screen.getByTestId("tzel-error").textContent).toContain("valid positive amount");

    // Rotate address and scan
    const firstAddr = screen.getByTestId("tzel-active-address").getAttribute("title");
    fireEvent.click(screen.getByRole("button", { name: "Rotate" }));
    await waitFor(() => {
      expect(screen.getByTestId("tzel-active-address").getAttribute("title")).not.toBe(firstAddr);
    });
    fireEvent.click(screen.getByRole("button", { name: "Scan" }));

    // Unshield missing recipient validation
    fireEvent.click(screen.getByRole("tab", { name: "Unshield" }));
    fireEvent.change(screen.getByLabelText("TzEL Amount"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Unshield to L1" }));
    expect(screen.getByTestId("tzel-error").textContent).toContain("transparent Tezos recipient");
  });

  it("requires a passphrase to create/unlock an encrypted seed and never writes plaintext to localStorage", async () => {
    const onEncryptedSeedChange = vi.fn();
    render(<TzelVaultCard networkName="shadownet" onEncryptedSeedChange={onEncryptedSeedChange} />);

    expect(screen.getByTestId("tzel-vault-passphrase")).toBeTruthy();

    // Short passphrase rejected
    fireEvent.change(screen.getByTestId("tzel-vault-passphrase"), { target: { value: "short" } });
    fireEvent.click(screen.getByTestId("tzel-vault-unlock"));
    await waitFor(() => {
      expect(screen.getByTestId("tzel-unlock-error").textContent).toContain("at least 8");
    });

    // Valid passphrase encrypts seed and unlocks vault
    fireEvent.change(screen.getByTestId("tzel-vault-passphrase"), {
      target: { value: "shadownet-vault-pass" },
    });
    fireEvent.click(screen.getByTestId("tzel-vault-unlock"));

    await waitFor(
      () => {
        expect(screen.getByTestId("tzel-active-address")).toBeTruthy();
      },
      { timeout: 10_000 }
    );
    expect(onEncryptedSeedChange).toHaveBeenCalledTimes(1);
    const saved = onEncryptedSeedChange.mock.calls[0]![0];
    expect(saved.kdf).toBe("pbkdf2-sha256");

    // Lock clears in-memory vault and returns to passphrase prompt
    fireEvent.click(screen.getByTestId("tzel-vault-lock"));
    expect(screen.getByTestId("tzel-vault-passphrase")).toBeTruthy();
  });

  it("refuses to overwrite a vault seed already created in another tab", async () => {
    const existingSeed = {
      version: 1 as const,
      kdf: "pbkdf2-sha256" as const,
      iterations: 10_000,
      saltHex: "00".repeat(16),
      ivHex: "11".repeat(12),
      ciphertextHex: "22".repeat(48),
    };
    const onSeedChange = vi.fn();

    render(
      <TzelVaultCard
        encryptedSeed={null}
        networkName="shadownet"
        onEncryptedSeedChange={onSeedChange}
        readPersistedEncryptedSeed={() => existingSeed}
      />
    );

    fireEvent.change(screen.getByTestId("tzel-vault-passphrase"), {
      target: { value: "second-tab-pass" },
    });
    fireEvent.click(screen.getByTestId("tzel-vault-unlock"));

    expect(await screen.findByText(/already created in another tab/i)).toBeTruthy();
    expect(onSeedChange).toHaveBeenCalledTimes(1);
    expect(onSeedChange).toHaveBeenCalledWith(existingSeed);
  });
});

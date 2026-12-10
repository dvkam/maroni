import { Modal } from "@maroni/components/ui";
import { logout } from "@maroni/state";
import type * as StateModule from "@maroni/state";

import { OffboardingForm } from "./OffboardingForm";
import { fireEvent, render, screen, waitFor } from "../../mocks/testUtils";

vi.mock("@maroni/state", async importOriginal => {
  const actual = await importOriginal<typeof StateModule>();
  return {
    ...actual,
    logout: vi.fn().mockResolvedValue(undefined),
  };
});

const renderForm = () =>
  render(
    <Modal isOpen={true} onClose={() => {}}>
      <OffboardingForm />
    </Modal>
  );

describe("OffboardingForm", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("clears the local native TzEL wallet before logging out", async () => {
    const events: string[] = [];
    const clearLocalWallet = vi.fn(() => {
      events.push("clearLocalWallet");
      return Promise.resolve(true);
    });
    vi.mocked(logout).mockImplementationOnce(() => {
      events.push("logout");
      return Promise.resolve();
    });
    vi.stubGlobal("tzelWallet", { clearLocalWallet });

    renderForm();

    fireEvent.click(screen.getByRole("checkbox"));
    const input = screen.getByPlaceholderText("Enter code word to confirm");
    fireEvent.change(input, { target: { value: "wasabi" } });
    fireEvent.blur(input);

    const confirmButton = screen.getByRole("button", { name: "Confirm" });
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);

    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
    expect(clearLocalWallet).toHaveBeenCalledOnce();
    expect(events).toEqual(["clearLocalWallet", "logout"]);
  });

  it("keeps the session intact and shows an error if clearing the native TzEL wallet fails", async () => {
    const clearLocalWallet = vi
      .fn()
      .mockRejectedValue(new Error("The native TzEL wallet is already working."));
    vi.stubGlobal("tzelWallet", { clearLocalWallet });

    renderForm();

    fireEvent.click(screen.getByRole("checkbox"));
    const input = screen.getByPlaceholderText("Enter code word to confirm");
    fireEvent.change(input, { target: { value: "wasabi" } });
    fireEvent.blur(input);

    const confirmButton = screen.getByRole("button", { name: "Confirm" });
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);

    expect(await screen.findByText("The native TzEL wallet is already working.")).toBeVisible();
    expect(logout).not.toHaveBeenCalled();
  });

  it("aborts logout cleanly if the native TzEL wipe confirmation is canceled", async () => {
    const clearLocalWallet = vi.fn().mockResolvedValue(false);
    vi.stubGlobal("tzelWallet", { clearLocalWallet });

    renderForm();

    fireEvent.click(screen.getByRole("checkbox"));
    const input = screen.getByPlaceholderText("Enter code word to confirm");
    fireEvent.change(input, { target: { value: "wasabi" } });
    fireEvent.blur(input);

    const confirmButton = screen.getByRole("button", { name: "Confirm" });
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);

    await waitFor(() => expect(clearLocalWallet).toHaveBeenCalledOnce());
    expect(logout).not.toHaveBeenCalled();
    expect(screen.queryByText(/Could not remove local TzEL wallet data/)).not.toBeInTheDocument();
  });
});

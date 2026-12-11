import { mockToast } from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { ShowSeedphrase } from "./ShowSeedphrase";
import { act, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

const goToStepMock = vi.fn();

const fixture = () => {
  const account = { type: "mnemonic" as const, mnemonic: mnemonic1 };
  return <ShowSeedphrase account={account} goToStep={goToStepMock} />;
};

describe("<ShowSeedphrase />", () => {
  test("mnemonic is displayed", async () => {
    const user = userEvent.setup();
    render(fixture());

    await act(() => user.click(screen.getByTestId("show-seedphrase-button")));

    mnemonic1.split(" ").forEach(word => {
      expect(screen.getByText(word)).toBeInTheDocument();
    });

    const confirmBtn = screen.getByRole("button", {
      name: "OK, I've recorded it",
    });
    expect(confirmBtn).toBeEnabled();
    await act(() => user.click(confirmBtn));

    expect(goToStepMock).toHaveBeenCalledWith({
      type: "verifySeedphrase",
      account: {
        type: "mnemonic",
        mnemonic: mnemonic1,
      },
    });
  });

  describe("copy to clipboard", () => {
    // Left in place after each test: the component clears the clipboard 30 seconds after a copy.
    const mockElectronAPI = (clipboardWriteText: () => Promise<void>) => {
      vi.stubGlobal("electronAPI", { clipboardWriteText, clipboardClear: vi.fn() });
    };

    it("confirms the copy", async () => {
      const user = userEvent.setup();
      const clipboardWriteText = vi.fn(() => Promise.resolve());
      mockElectronAPI(clipboardWriteText);
      render(fixture());

      await act(() => user.click(screen.getByRole("button", { name: "Copy to clipboard" })));

      expect(clipboardWriteText).toHaveBeenCalledWith(mnemonic1);
      await waitFor(() => expect(screen.getByText("Copied!")).toBeVisible());
      expect(mockToast).not.toHaveBeenCalled();
    });

    it("tells the user when the copy fails", async () => {
      const user = userEvent.setup();
      mockElectronAPI(() => Promise.reject(new Error("Request refused")));
      render(fixture());

      await act(() => user.click(screen.getByRole("button", { name: "Copy to clipboard" })));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith({
          description: "Maroni couldn't copy the seed phrase. Write the words down instead.",
          status: "error",
        })
      );
    });
  });
});

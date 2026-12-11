import { mockToast } from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { ShowSeedphrase } from "./ShowSeedphrase";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

const goToStepMock = vi.fn();

const fixture = () => {
  const account = { type: "mnemonic" as const, mnemonic: mnemonic1 };
  return <ShowSeedphrase account={account} goToStep={goToStepMock} />;
};

const electronAPI = {
  clipboardWriteText: vi.fn(() => Promise.resolve()),
  clipboardClear: vi.fn(),
};

// Clicks with fake timers running and lets the clipboard write settle.
const clickCopy = async (button: HTMLElement) => {
  await act(() => {
    fireEvent.click(button);
    return Promise.resolve();
  });
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("<ShowSeedphrase />", () => {
  test("closes the 'Copied!' popover two seconds after it opens", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("electronAPI", electronAPI);
    render(fixture());
    const button = screen.getByRole("button", { name: "Copy to clipboard" });

    await clickCopy(button);
    expect(electronAPI.clipboardWriteText).toHaveBeenCalledWith(mnemonic1);
    expect(button).toHaveAttribute("aria-expanded", "true");

    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(button).toHaveAttribute("aria-expanded", "true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("still clears the clipboard after it unmounts, and leaves no other timer behind", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("electronAPI", electronAPI);
    const { unmount } = render(fixture());
    const button = screen.getByRole("button", { name: "Copy to clipboard" });

    await clickCopy(button);
    // Lets the popover finish opening, so only the component's own timers are left pending.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(button).toHaveAttribute("aria-expanded", "true");

    unmount();

    // The one left is the clipboard clear.
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(29_499);
    expect(electronAPI.clipboardClear).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(electronAPI.clipboardClear).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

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
      expect(screen.getByRole("button", { name: "Copy to clipboard" })).toHaveAttribute(
        "aria-expanded",
        "false"
      );
    });

    it("schedules no clipboard clearing after a failed copy", async () => {
      vi.useFakeTimers();
      const clipboardClear = vi.fn();
      vi.stubGlobal("electronAPI", {
        clipboardWriteText: () => Promise.reject(new Error("Request refused")),
        clipboardClear,
      });
      const { unmount } = render(fixture());
      const button = screen.getByRole("button", { name: "Copy to clipboard" });

      await clickCopy(button);
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(button).toHaveAttribute("aria-expanded", "false");
      unmount();

      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60_000);
      expect(clipboardClear).not.toHaveBeenCalled();
    });
  });
});

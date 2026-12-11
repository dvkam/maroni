import { mnemonic1 } from "@maroni/test-utils";

import { ShowSeedphrase } from "./ShowSeedphrase";
import { act, fireEvent, render, screen, userEvent } from "../../../mocks/testUtils";

const goToStepMock = vi.fn();

const fixture = () => {
  const account = { type: "mnemonic" as const, mnemonic: mnemonic1 };
  return <ShowSeedphrase account={account} goToStep={goToStepMock} />;
};

const electronAPI = { clipboardWriteText: vi.fn(), clipboardClear: vi.fn() };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("<ShowSeedphrase />", () => {
  test("closes the 'Copied!' popover two seconds after it opens", () => {
    vi.useFakeTimers();
    vi.stubGlobal("electronAPI", electronAPI);
    render(fixture());
    const button = screen.getByRole("button", { name: "Copy to clipboard" });

    fireEvent.click(button);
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

  test("still clears the clipboard after it unmounts, and leaves no other timer behind", () => {
    vi.useFakeTimers();
    vi.stubGlobal("electronAPI", electronAPI);
    const { unmount } = render(fixture());
    const button = screen.getByRole("button", { name: "Copy to clipboard" });

    fireEvent.click(button);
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
});

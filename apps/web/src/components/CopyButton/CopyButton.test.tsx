import { CopyButton } from "./CopyButton";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../testUtils";

afterEach(() => {
  vi.useRealTimers();
});

describe("<CopyButton />", () => {
  it("closes the 'Copied!' popover a second after it opens", () => {
    vi.useFakeTimers();
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<CopyButton value="hello">Copy</CopyButton>);
    const button = screen.getByTestId("copy-button");

    fireEvent.click(button);
    expect(screen.getByText("Copied!")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(button).toHaveAttribute("aria-expanded", "true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("leaves no timer behind when it unmounts while 'Copied!' is open", () => {
    vi.useFakeTimers();
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const { unmount } = render(<CopyButton value="hello">Copy</CopyButton>);
    const button = screen.getByTestId("copy-button");

    fireEvent.click(button);
    // Lets the popover finish opening, so only its close timer is left pending.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(button).toHaveAttribute("aria-expanded", "true");

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("copies the value to the clipboard", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText");

    render(<CopyButton value="hello">Copy</CopyButton>);

    await waitFor(async () => {
      await act(() => user.click(screen.getByTestId("copy-button")));
    });

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("hello");
  });

  it("disables copy logic when isCopyDisabled is true", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText");

    render(
      <CopyButton isCopyDisabled value="hello">
        Copy
      </CopyButton>
    );

    await act(() => user.click(screen.getByTestId("copy-button")));

    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });
});

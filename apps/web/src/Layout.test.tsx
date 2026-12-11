import { type ImplicitAccount, mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import { addTestAccount, makeStore } from "@maroni/state";

import { SecurityWarningModal } from "./components/SecurityWarningModal";
import { Layout } from "./Layout";
import { act, dynamicModalContextMock, fireEvent, render, screen } from "./testUtils";

vi.mock("@maroni/data-polling", () => ({
  useDataPolling: vi.fn(),
  usePrefetchOperations: () => vi.fn(),
}));

vi.mock("./components/Footer", () => ({ Footer: () => null }));
vi.mock("./components/Header", () => ({ Header: () => null }));
vi.mock("./components/Main", () => ({ Main: () => null }));
vi.mock("./components/Navbar", () => ({ Navbar: () => null }));
vi.mock("./components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("./components/Sidebar", () => ({ Sidebar: () => null }));

// Each warning is a button that closes it, as the real ones do once the user has read them.
vi.mock("./components/SecurityWarningModal", async () => {
  const { useDynamicModalContext } = await import("@maroni/components");
  return {
    SecurityWarningModal: () => (
      <button onClick={useDynamicModalContext().onClose}>Close security warning</button>
    ),
  };
});
vi.mock("./components/SocialLoginWarningModal/SocialLoginWarningModal", async () => {
  const { useDynamicModalContext } = await import("@maroni/components");
  return {
    SocialLoginWarningModal: () => (
      <button onClick={useDynamicModalContext().onClose}>Close social login warning</button>
    ),
  };
});

afterEach(() => {
  vi.useRealTimers();
});

const renderLayout = (account: ImplicitAccount = mockMnemonicAccount(0)) => {
  const store = makeStore();
  addTestAccount(store, account);
  return render(<Layout />, { store });
};

describe("<Layout />", () => {
  it("opens the security warning half a second after it mounts", () => {
    vi.useFakeTimers();
    renderLayout();

    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("button", { name: "Close security warning" })).toBeVisible();
  });

  it("opens the next warning 300 ms after the previous one closes", async () => {
    vi.useFakeTimers();
    renderLayout(mockSocialAccount(0));
    act(() => {
      vi.advanceTimersByTime(500);
    });

    fireEvent.click(screen.getByRole("button", { name: "Close social login warning" }));
    // The warnings follow each other through promises, so the timers are advanced with the
    // variants that also let those settle.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(2);
    expect(dynamicModalContextMock.openWith).toHaveBeenLastCalledWith(
      <SecurityWarningModal />,
      expect.objectContaining({ closeOnEsc: false, size: "xl" })
    );
  });

  it("leaves no timer behind when it unmounts before the first warning opens", () => {
    vi.useFakeTimers();
    const { unmount } = renderLayout();

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("opens no further warning once it has unmounted", async () => {
    vi.useFakeTimers();
    const { rerender } = renderLayout(mockSocialAccount(0));
    act(() => {
      vi.advanceTimersByTime(500);
    });

    // Only the layout goes: the open warning stays, as the modal it is in belongs to the app root.
    rerender(null);
    fireEvent.click(screen.getByRole("button", { name: "Close social login warning" }));
    // Runs whatever is still pending, the closing modal's own timers included, and lets the
    // promises the warnings follow each other through settle.
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

import { mockToast } from "@maroni/state";
import { useEffect } from "react";

import { FAILED_AGAIN_TEXT, INCOMPLETE_TEXT, INCOMPLETE_TITLE } from "./IncompleteWipe";
import { useOffboardingModal } from "./useOffboardingModal";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";
import { vault as persistor } from "../../vault/appVault";

vi.mock("../../vault/appVault", () => ({
  vault: {
    pause: vi.fn(),
    flush: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn(),
    lock: vi.fn().mockResolvedValue(undefined),
    getState: () => ({ status: "empty", passwordChosen: false }),
  },
}));

type WipeAnswer = { status: "wiped" } | { status: "incomplete" };

const originalLocation = window.location;
const replace = vi.fn();

// What the page held each time the main process was asked to wipe.
let atWipe: { storedKeys: number; pauses: number; replaced: boolean }[] = [];

// Answers the wipes in turn with the answers given, the last one from then on.
const mockWipe = (...answers: (() => Promise<WipeAnswer>)[]) => {
  const wipeLocalData = vi.fn(() => {
    atWipe.push({
      storedKeys: localStorage.length,
      pauses: vi.mocked(persistor.pause).mock.calls.length,
      replaced: replace.mock.calls.length > 0,
    });
    const answer = answers[Math.min(atWipe.length, answers.length) - 1]!;
    return answer();
  });
  vi.stubGlobal("electronAPI", { wipeLocalData });
  return wipeLocalData;
};

const wiped = () => Promise.resolve<WipeAnswer>({ status: "wiped" });
const incomplete = () => Promise.resolve<WipeAnswer>({ status: "incomplete" });
const refused = () => Promise.reject<WipeAnswer>(new Error("Request refused"));

// The dialog as the settings open it, in front of a stand-in for the rest of the app.
const SettingsWithDialog = () => {
  const { modalElement, onOpen } = useOffboardingModal();
  useEffect(() => {
    onOpen();
  }, [onOpen]);
  return (
    <>
      <button type="button">Send</button>
      {modalElement}
    </>
  );
};

const submitOffboarding = async () => {
  const user = userEvent.setup();
  render(<SettingsWithDialog />);
  await act(() => user.click(screen.getByRole("checkbox")));
  await act(() => user.type(screen.getByPlaceholderText("Enter code word to confirm"), "wasabi"));
  await act(() => user.click(screen.getByRole("button", { name: "Confirm" })));
  return user;
};

const expectNothingPersisted = () => {
  expect(localStorage.length).toBe(0);
  expect(persistor.pause).toHaveBeenCalledTimes(1);
  expect(persistor.resume).not.toHaveBeenCalled();
};

beforeEach(() => {
  atWipe = [];
  localStorage.setItem("maroni:persist:v1:accounts", "the wallet");
  sessionStorage.setItem("session", "value");
  // What the test router's hash history reads, and the reload that logout asks for.
  const { href, origin, pathname, search, hash } = originalLocation;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { href, origin, pathname, search, hash, replace },
  });
});

afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  vi.unstubAllGlobals();
});

describe("off-boarding", () => {
  it("says what it removes, without claiming more", async () => {
    render(<SettingsWithDialog />);

    expect(
      await screen.findByText(
        "This removes your accounts, contacts, settings and cached data from this computer."
      )
    ).toBeVisible();
  });

  it("asks the main process to wipe after the page cleared its storage, then reloads", async () => {
    const wipeLocalData = mockWipe(wiped);

    await submitOffboarding();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(wipeLocalData).toHaveBeenCalledTimes(1);
    expect(atWipe).toEqual([{ storedKeys: 0, pauses: 1, replaced: false }]);
    expect(sessionStorage.length).toBe(0);
    expect(screen.queryByText(INCOMPLETE_TITLE)).not.toBeInTheDocument();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("reloads without a main process to ask when the page runs without Electron", async () => {
    vi.stubGlobal("electronAPI", undefined);

    await submitOffboarding();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(localStorage.length).toBe(0);
    expect(screen.queryByText(INCOMPLETE_TITLE)).not.toBeInTheDocument();
    expect(mockToast).not.toHaveBeenCalled();
  });

  describe.each([
    ["reports that something may remain", incomplete],
    ["refuses", refused],
  ])("when the main process %s", (_, answer) => {
    it("says so in the dialog, which nothing closes and which keeps the app out of reach", async () => {
      mockWipe(answer);
      const user = await submitOffboarding();

      expect(await screen.findByRole("heading", { name: INCOMPLETE_TITLE })).toBeVisible();
      expect(screen.getByText(INCOMPLETE_TEXT)).toBeVisible();
      await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus());
      expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

      await act(() => user.keyboard("{Escape}"));
      expect(screen.getByRole("heading", { name: INCOMPLETE_TITLE })).toBeVisible();
      // The app behind the dialog is hidden from assistive technology. jsdom has no `inert`, so
      // that the focus stays in the dialog is checked in a browser, by the gallery test.
      expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();

      expect(replace).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
      expectNothingPersisted();
    });
  });

  it("tries again with the main process only, and says once when that fails too", async () => {
    const wipeLocalData = mockWipe(incomplete);
    const user = await submitOffboarding();
    await screen.findByRole("heading", { name: INCOMPLETE_TITLE });

    await act(() => user.click(screen.getByRole("button", { name: "Try again" })));
    expect(await screen.findByText(FAILED_AGAIN_TEXT)).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
    await act(() => user.click(screen.getByRole("button", { name: "Try again" })));
    await waitFor(() => expect(wipeLocalData).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());

    // Only the wipe ran again: logout, which pauses the persistor, ran once.
    expect(atWipe.map(({ pauses }) => pauses)).toEqual([1, 1, 1]);
    expect(screen.getAllByText(FAILED_AGAIN_TEXT)).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(FAILED_AGAIN_TEXT);
    expect(mockToast).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expectNothingPersisted();
  });

  it("reloads once a retry clears everything", async () => {
    const wipeLocalData = mockWipe(refused, wiped);
    const user = await submitOffboarding();
    await screen.findByRole("heading", { name: INCOMPLETE_TITLE });

    await act(() => user.click(screen.getByRole("button", { name: "Try again" })));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(wipeLocalData).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(FAILED_AGAIN_TEXT)).not.toBeInTheDocument();
    expectNothingPersisted();
  });

  it("reloads on Continue without asking the main process again", async () => {
    const wipeLocalData = mockWipe(incomplete);
    const user = await submitOffboarding();
    await screen.findByRole("heading", { name: INCOMPLETE_TITLE });

    await act(() => user.click(screen.getByRole("button", { name: "Continue" })));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(wipeLocalData).toHaveBeenCalledTimes(1);
    expectNothingPersisted();
  });
});

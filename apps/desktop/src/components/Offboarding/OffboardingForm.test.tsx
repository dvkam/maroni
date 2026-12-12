import { Modal, ModalContent } from "@maroni/components/ui";
import { mockToast } from "@maroni/state";

import { OFFBOARDING_INCOMPLETE } from "./offboard";
import { OffboardingForm } from "./OffboardingForm";
import { act, render, screen, userEvent, waitFor } from "../../mocks/testUtils";
import { persistor } from "../../utils/persistor";

vi.mock("../../utils/persistor", () => ({
  persistor: { pause: vi.fn(), flush: vi.fn().mockResolvedValue(undefined), persist: vi.fn() },
}));

type WipeAnswer = { status: "wiped" } | { status: "incomplete" };

const originalLocation = window.location;
const replace = vi.fn();

// What the page held when the main process was asked to wipe.
let atWipe: { storedKeys: number; paused: boolean; replaced: boolean } | undefined;

const mockWipe = (answer: () => Promise<WipeAnswer>) => {
  const wipeLocalData = vi.fn(() => {
    atWipe = {
      storedKeys: localStorage.length,
      paused: vi.mocked(persistor.pause).mock.calls.length > 0,
      replaced: replace.mock.calls.length > 0,
    };
    return answer();
  });
  vi.stubGlobal("electronAPI", { wipeLocalData });
  return wipeLocalData;
};

const offboard = async () => {
  const user = userEvent.setup();
  render(
    <Modal isOpen onClose={() => {}}>
      <ModalContent>
        <OffboardingForm />
      </ModalContent>
    </Modal>
  );
  await act(() => user.click(screen.getByRole("checkbox")));
  await act(() => user.type(screen.getByPlaceholderText("Enter code word to confirm"), "wasabi"));
  await act(() => user.click(screen.getByRole("button", { name: "Confirm" })));
};

beforeEach(() => {
  atWipe = undefined;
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

describe("<OffboardingForm />", () => {
  it("says what it removes, without claiming more", () => {
    render(
      <Modal isOpen onClose={() => {}}>
        <ModalContent>
          <OffboardingForm />
        </ModalContent>
      </Modal>
    );

    expect(
      screen.getByText(
        "This removes your accounts, contacts, settings and cached data from this computer."
      )
    ).toBeVisible();
  });

  it("asks the main process to wipe after the page cleared its storage, then reloads", async () => {
    const wipeLocalData = mockWipe(() => Promise.resolve({ status: "wiped" }));

    await offboard();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(wipeLocalData).toHaveBeenCalledTimes(1);
    expect(atWipe).toEqual({ storedKeys: 0, paused: true, replaced: false });
    expect(sessionStorage.length).toBe(0);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<WipeAnswer>]>([
    ["reports that something may remain", () => Promise.resolve({ status: "incomplete" })],
    ["refuses", () => Promise.reject(new Error("Request refused"))],
  ])(
    "tells the person that data may remain and does not reload when the main process %s",
    async (_, answer) => {
      const wipeLocalData = mockWipe(answer);

      await offboard();

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({ description: OFFBOARDING_INCOMPLETE, status: "error" })
        )
      );
      expect(wipeLocalData).toHaveBeenCalledTimes(1);
      expect(atWipe).toEqual({ storedKeys: 0, paused: true, replaced: false });
      expect(replace).not.toHaveBeenCalled();
    }
  );
});

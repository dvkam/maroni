import { assetSearchShortcut, useAssetSearchShortcut } from "./trigger";
import { createPersonConfirmationGate } from "../commands";
import { useDynamicModalContext } from "../components/DynamicDisclosure";
import { type MaroniKeyModifiers, type MaroniUi, installMaroniUi } from "../utils/maroniUi";
import { act, render } from "../testUtils";
import { Modal, ModalContent, ModalOverlay } from "../ui";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0";

let open: ReturnType<typeof vi.fn<() => void>>;

const Page = ({ isModalOpen = false }: { isModalOpen?: boolean }) => {
  useAssetSearchShortcut(open);
  return (
    <>
      <input
        aria-label="Note"
        // A field with a shortcut of its own on the same key.
        onKeyDown={event => {
          if (event.key === "k") {
            event.preventDefault();
          }
        }}
      />
      <Modal isOpen={isModalOpen} onClose={() => {}}>
        <ModalOverlay />
        <ModalContent>Another dialog</ModalContent>
      </Modal>
    </>
  );
};

// A command that asks the person to confirm it, in the app's modal, as the command bus does.
const AskingCommand = () => {
  const { openWith } = useDynamicModalContext();
  useAssetSearchShortcut(open);
  return (
    <button
      onClick={() => {
        void createPersonConfirmationGate(() => openWith)({
          commandId: "send.open",
          summary: "Opens the send form.",
        });
      }}
      type="button"
    >
      Run a command
    </button>
  );
};

/** Presses a key through `window.maroniApi`, as an agent driving the app would. */
const press = (key: string, modifiers?: MaroniKeyModifiers) => {
  installMaroniUi(window);
  const api = (window as Window & { maroniApi?: MaroniUi }).maroniApi!;
  act(() => {
    api.pressGlobalKey(key, modifiers);
  });
};

const setUserAgent = (userAgent: string) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
};

beforeEach(() => {
  open = vi.fn<() => void>();
});

describe("useAssetSearchShortcut", () => {
  it("opens the search with Ctrl+K, and with Cmd+K on a Mac", () => {
    setUserAgent(WINDOWS);
    render(<Page />);

    press("k", { metaKey: true });
    press("k", { ctrlKey: true, shiftKey: true });
    press("k");
    expect(open).not.toHaveBeenCalled();
    press("k", { ctrlKey: true });
    press("K", { ctrlKey: true });
    expect(open).toHaveBeenCalledTimes(2);

    setUserAgent(MAC);
    // On a Mac, Ctrl+K belongs to text fields.
    press("k", { ctrlKey: true });
    expect(open).toHaveBeenCalledTimes(2);
    press("k", { metaKey: true });
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("keeps the browser from taking the key for its own search", () => {
    setUserAgent(WINDOWS);
    render(<Page />);
    const event = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    act(() => {
      document.body.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("leaves the key to a field that handles it, and to another dialog that is open", () => {
    setUserAgent(WINDOWS);
    const view = render(<Page />);

    act(() => view.getByRole("textbox", { name: "Note" }).focus());
    press("k", { ctrlKey: true });
    expect(open).not.toHaveBeenCalled();

    act(() => view.getByRole("textbox", { name: "Note" }).blur());
    view.rerender(<Page isModalOpen />);
    expect(view.getByRole("dialog")).toBeVisible();
    press("k", { ctrlKey: true });
    expect(open).not.toHaveBeenCalled();
  });

  it("leaves the key alone while a command waits for the person's confirmation", async () => {
    setUserAgent(WINDOWS);
    const view = render(<AskingCommand />);

    act(() => view.getByRole("button", { name: "Run a command" }).click());
    expect(await view.findByRole("dialog")).toBeVisible();
    press("k", { ctrlKey: true });

    expect(open).not.toHaveBeenCalled();
  });

  it("stops listening when the signed-in screen goes", () => {
    setUserAgent(WINDOWS);
    const view = render(<Page />);

    view.unmount();
    press("k", { ctrlKey: true });

    expect(open).not.toHaveBeenCalled();
  });
});

describe("assetSearchShortcut", () => {
  it("names the key as each platform writes it", () => {
    expect(assetSearchShortcut(MAC)).toMatchObject({ label: "⌘K", ariaKeyShortcuts: "Meta+K" });
    expect(assetSearchShortcut(WINDOWS)).toMatchObject({
      label: "Ctrl+K",
      ariaKeyShortcuts: "Control+K",
    });
  });
});

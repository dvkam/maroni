import { mockFileInput } from "@maroni/test-utils";
import { useEffect, useRef, useState } from "react";

import { type MaroniUi, installMaroniUi } from "./maroniUi";
import { act, render, screen, waitFor } from "../testUtils";
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  Popover,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  useOutsideClick,
} from "../ui";

declare global {
  interface Window {
    maroniApi?: MaroniUi;
  }
}

const getApi = (): MaroniUi => {
  installMaroniUi(window);
  return window.maroniApi!;
};

/** Everything below reaches the page through `window.maroniApi` and nothing else. */
const drive = <T,>(interaction: (api: MaroniUi) => T): T => {
  let result: T | undefined;
  act(() => {
    result = interaction(getApi());
  });
  return result!;
};

const idOf = (label: string): string => {
  const matches = getApi()
    .list()
    .filter(control => control.label === label);
  expect(matches.map(control => control.role)).toHaveLength(1);
  return matches[0]!.id;
};

const Search = ({ onOutside }: { onOutside: () => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  useOutsideClick({ ref, handler: onOutside });
  return (
    <div ref={ref}>
      <input aria-label="Search" />
    </div>
  );
};

const Pill = () => {
  const [hovers, setHovers] = useState<string[]>([]);
  return (
    <div onMouseEnter={() => setHovers(seen => [...seen, "row in"])}>
      <div
        data-maroni-control="Address actions"
        onMouseEnter={() => setHovers(seen => [...seen, "pill in"])}
        onMouseLeave={() => setHovers(seen => [...seen, "pill out"])}
      >
        tz1…
      </div>
      <output>{hovers.join(", ")}</output>
    </div>
  );
};

const NftDrawer = () => {
  const [isOpen, setIsOpen] = useState(true);
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, []);
  return isOpen ? <aside>NFT details</aside> : null;
};

const describeFile = async (file?: File) =>
  file ? `${file.name} (${file.type}): ${await file.text()}` : "nothing";

const Upload = () => {
  const [chosen, setChosen] = useState("nothing");
  return (
    <>
      <button onClick={() => document.getElementById("backup")?.click()} type="button">
        Choose file
      </button>
      <input
        style={{ display: "none" }}
        accept=".json"
        aria-label="Backup file"
        id="backup"
        onChange={event => {
          void describeFile(event.target.files?.[0]).then(setChosen);
        }}
        type="file"
      />
      <output>{chosen}</output>
      <div hidden>
        <input aria-label="Unreachable file" type="file" />
      </div>
      <input aria-label="Name" />
      <input aria-label="Locked file" disabled type="file" />
    </>
  );
};

const Drawer = () => {
  const [top, setTop] = useState(0);
  return (
    <div
      data-maroni-control="Drawer content"
      onScroll={event => setTop(event.currentTarget.scrollTop)}
    >
      <output>{top}</output>
      <button type="button">Last row</button>
    </div>
  );
};

describe("maroniApi.press", () => {
  it("sends a whole pointer press to the control and focuses it", () => {
    render(
      <>
        <ul>
          <li data-maroni-control="Suggested contact">tz1…</li>
        </ul>
        <button type="button">Send</button>
        <button disabled type="button">
          Disabled
        </button>
      </>
    );
    const suggestion = screen.getByRole("listitem");
    const events: string[] = [];
    for (const type of ["click", "mouseup", "pointerup", "mousedown", "pointerdown"]) {
      suggestion.addEventListener(type, () => {
        events.push(type);
      });
    }

    expect(drive(api => api.press(idOf("Suggested contact")))).toBe(true);

    expect(events).toEqual(["pointerdown", "mousedown", "pointerup", "mouseup", "click"]);
    expect(drive(api => api.press(idOf("Send")))).toBe(true);
    expect(screen.getByRole("button", { name: "Send" })).toHaveFocus();
    expect(drive(api => api.press(idOf("Disabled")))).toBe(false);
    expect(drive(api => api.press("missing-id"))).toBe(false);
  });

  it("drops the mouse events when pointerdown is cancelled, as a browser does", () => {
    render(<div data-maroni-control="Scrubber" data-testid="scrubber" />);
    const scrubber = screen.getByTestId("scrubber");
    const events: string[] = [];
    scrubber.addEventListener("pointerdown", event => event.preventDefault());
    for (const type of ["mousedown", "pointerup", "mouseup", "click"]) {
      scrubber.addEventListener(type, () => {
        events.push(type);
      });
    }

    drive(api => api.press(idOf("Scrubber")));

    expect(events).toEqual(["pointerup", "click"]);
  });

  it("lands outside every control when it has no id: outside-click hooks fire and focus leaves", () => {
    const onOutside = vi.fn<() => void>();
    render(<Search onOutside={onOutside} />);
    drive(api => api.press(idOf("Search")));
    expect(onOutside).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Search")).toHaveFocus();

    expect(drive(api => api.press())).toBe(true);

    expect(onOutside).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Search")).not.toHaveFocus();
  });

  it("dismisses an open popover", () => {
    const onClose = vi.fn<() => void>();
    render(
      <Popover defaultIsOpen onClose={onClose}>
        <PopoverTrigger>
          <span role="button" tabIndex={0}>
            Details
          </span>
        </PopoverTrigger>
        <PopoverContent>
          <PopoverBody>
            <button type="button">Copy</button>
          </PopoverBody>
        </PopoverContent>
      </Popover>
    );

    drive(api => api.press(idOf("Copy")));
    expect(onClose).not.toHaveBeenCalled();
    drive(api => api.press());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    { closeOnOverlayClick: true, closed: 1 },
    { closeOnOverlayClick: false, closed: 0 },
  ])(
    "closes a modal through its overlay only when the modal allows it: $closeOnOverlayClick",
    ({ closeOnOverlayClick, closed }) => {
      const onClose = vi.fn<() => void>();
      render(
        <Modal closeOnOverlayClick={closeOnOverlayClick} isOpen onClose={onClose}>
          <ModalOverlay />
          <ModalContent>
            <ModalBody>
              <button type="button">Confirm</button>
            </ModalBody>
          </ModalContent>
        </Modal>
      );

      drive(api => api.press(idOf("Confirm")));
      expect(onClose).not.toHaveBeenCalled();
      drive(api => api.press());

      expect(onClose).toHaveBeenCalledTimes(closed);
    }
  );
});

describe("maroniApi.hover", () => {
  it("moves the pointer onto a control and off it again", () => {
    render(<Pill />);

    expect(drive(api => api.hover(idOf("Address actions")))).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("row in, pill in");

    expect(drive(api => api.hover(idOf("Address actions"), false))).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("row in, pill in, pill out");
    expect(drive(api => api.hover("missing-id"))).toBe(false);
  });

  it("opens and closes a tooltip, whose trigger is cataloged with its public text only", async () => {
    render(
      <>
        <Tooltip label="tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb" openDelay={0}>
          <span>tz1VS…cjb</span>
        </Tooltip>
        <div data-maroni-private>
          <Tooltip label="Secret" openDelay={0}>
            <span>Hidden words</span>
          </Tooltip>
        </div>
      </>
    );
    expect(JSON.stringify(getApi().list())).not.toContain("Hidden words");

    drive(api => api.hover(idOf("tz1VS…cjb")));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb"
    );

    drive(api => api.hover(idOf("tz1VS…cjb"), false));
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  });
});

describe("maroniApi.pressGlobalKey", () => {
  it("reaches document listeners on a page that has no control to aim at", () => {
    render(<NftDrawer />);
    expect(getApi().list()).toEqual([]);

    expect(drive(api => api.pressGlobalKey("Escape"))).toBe(true);

    expect(screen.queryByText("NFT details")).not.toBeInTheDocument();
  });

  it("goes to the focused element, and closes a modal with Escape", () => {
    const onClose = vi.fn<() => void>();
    const onKeyDown = vi.fn<(key: string) => void>();
    render(
      <Modal isOpen onClose={onClose}>
        <ModalOverlay />
        <ModalContent>
          <ModalBody>
            <input aria-label="Name" onKeyDown={event => onKeyDown(event.key)} />
          </ModalBody>
        </ModalContent>
      </Modal>
    );
    drive(api => api.invoke(idOf("Name")));

    drive(api => api.pressGlobalKey("a"));
    expect(onKeyDown).toHaveBeenCalledWith("a");
    expect(onClose).not.toHaveBeenCalled();
    drive(api => api.pressGlobalKey("Escape"));

    expect(onClose).toHaveBeenCalled();
  });

  it("holds the modifiers of a shortcut, and only those set to true", () => {
    const pressed: string[] = [];
    const onKeyDown = (event: KeyboardEvent) => {
      const held = (["ctrlKey", "metaKey", "shiftKey", "altKey"] as const).filter(
        name => event[name]
      );
      pressed.push([...held, event.key].join("+"));
    };
    document.addEventListener("keydown", onKeyDown);

    drive(api => api.pressGlobalKey("k", { ctrlKey: true }));
    drive(api => api.pressGlobalKey("k", { metaKey: true, shiftKey: true }));
    // What a page script might pass instead of a set of modifiers.
    const notModifiers: unknown = { ctrlKey: "yes", altKey: 1 };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- calls it as a page script could
    drive(api => api.pressGlobalKey("k", notModifiers as { ctrlKey: boolean }));
    drive(api => api.pressGlobalKey("k"));
    document.removeEventListener("keydown", onKeyDown);

    expect(pressed).toEqual(["ctrlKey+k", "metaKey+shiftKey+k", "k", "k"]);
  });
});

describe("maroniApi.setFiles", () => {
  beforeEach(mockFileInput);

  it("chooses a file in an input the page keeps hidden behind a button", async () => {
    render(<Upload />);
    const labels = getApi()
      .list()
      .map(control => control.label);
    expect(labels).toContain("Backup file");
    expect(labels).not.toContain("Unreachable file");
    const file = { name: "backup.json", content: '{"version":2}', type: "application/json" };

    expect(drive(api => api.setFiles(idOf("Backup file"), [file]))).toBe(true);

    expect(await screen.findByText('backup.json (application/json): {"version":2}')).toBeVisible();
    expect(screen.getByLabelText<HTMLInputElement>("Backup file").value).toBe(
      "C:\\fakepath\\backup.json"
    );
    expect(JSON.stringify(getApi().list())).not.toContain("backup.json");
    expect(drive(api => api.setFiles(idOf("Backup file"), []))).toBe(true);
    expect(await screen.findByText("nothing")).toBeVisible();
  });

  it("refuses what the native picker would not allow", () => {
    render(<Upload />);
    const file = { name: "a.json", content: "{}" };

    expect(drive(api => api.setFiles(idOf("Backup file"), [file, file]))).toBe(false);
    expect(drive(api => api.setFiles(idOf("Name"), [file]))).toBe(false);
    expect(drive(api => api.setFiles(idOf("Locked file"), [file]))).toBe(false);
    expect(drive(api => api.setFiles("missing-id", [file]))).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent("nothing");
  });
});

describe("maroniApi.scroll", () => {
  it("scrolls inside a control and tells its scroll handler", () => {
    render(<Drawer />);

    expect(drive(api => api.scroll(idOf("Drawer content"), 120))).toBe(true);

    expect(screen.getByRole("status")).toHaveTextContent("120");
    expect(drive(api => api.scroll("missing-id", 10))).toBe(false);
  });

  it("scrolls a control into view, and scrolls the page when the id is null", () => {
    const scrollIntoView = vi.fn<(options: ScrollIntoViewOptions) => void>();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const onScroll = vi.fn<() => void>();
    window.addEventListener("scroll", onScroll);
    render(<Drawer />);

    expect(drive(api => api.scroll(idOf("Last row")))).toBe(true);
    expect(scrollIntoView.mock.contexts).toEqual([screen.getByRole("button")]);

    expect(drive(api => api.scroll(null, 600))).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith(0, 600);
    expect(onScroll).toHaveBeenCalledTimes(1);
    window.removeEventListener("scroll", onScroll);
  });
});

it("keeps the API frozen, with the ten page methods first and the command bus after them", () => {
  expect(Object.isFrozen(drive(api => api))).toBe(true);
  expect(Object.keys(drive(api => api))).toEqual([
    "list",
    "target",
    "invoke",
    "setValue",
    "pressKey",
    "press",
    "hover",
    "pressGlobalKey",
    "setFiles",
    "scroll",
    "commands",
    "dispatch",
    "state",
    "subscribe",
  ]);
});

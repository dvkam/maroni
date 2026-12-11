import { act, render, screen } from "../testUtils";
import { useContentOverflow } from "./useContentOverflow";

// jsdom lays nothing out: each test says how tall the box and its content are, and calls the
// observer when they change, as a browser would.
let contentHeight = 0;
const BOX_HEIGHT = 300;
let resized: (() => void) | undefined;
const observed: Element[] = [];
const disconnect = vi.fn();

class FakeResizeObserver {
  constructor(callback: () => void) {
    resized = callback;
  }
  observe(element: Element) {
    observed.push(element);
  }
  disconnect() {
    disconnect();
  }
}

const Box = () => {
  const { ref, overflows } = useContentOverflow();
  return (
    <>
      <div ref={ref} data-testid="box">
        <p>content</p>
      </div>
      <span>{overflows ? "overflows" : "fits"}</span>
    </>
  );
};

describe("useContentOverflow", () => {
  beforeEach(() => {
    contentHeight = 0;
    resized = undefined;
    observed.length = 0;
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => BOX_HEIGHT);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() =>
      Math.max(contentHeight, BOX_HEIGHT)
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("says whether the content is taller than the box when it mounts", () => {
    contentHeight = 1200;
    render(<Box />);

    expect(screen.getByText("overflows")).toBeVisible();
  });

  it("follows the content as it grows and shrinks", () => {
    contentHeight = 120;
    render(<Box />);
    expect(screen.getByText("fits")).toBeVisible();
    expect(observed).toEqual([screen.getByTestId("box"), screen.getByText("content")]);

    contentHeight = 301;
    act(() => resized?.());
    expect(screen.getByText("overflows")).toBeVisible();

    contentHeight = 300;
    act(() => resized?.());
    expect(screen.getByText("fits")).toBeVisible();
  });

  it("stops observing when the box goes", () => {
    const { unmount } = render(<Box />);

    unmount();

    expect(disconnect).toHaveBeenCalled();
  });

  it("keeps its first answer where there is no ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    contentHeight = 1200;

    render(<Box />);

    expect(screen.getByText("overflows")).toBeVisible();
  });
});

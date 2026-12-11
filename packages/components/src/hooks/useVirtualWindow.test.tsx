import { act, fireEvent, render, screen } from "@testing-library/react";

import {
  type VirtualLayout,
  type VirtualWindow,
  computeVirtualWindow,
  useVirtualWindow,
  virtualListItemProps,
  virtualSlots,
  visibleSpan,
} from "./useVirtualWindow";

const list = (count: number, overrides: Partial<VirtualLayout> = {}): VirtualLayout => ({
  count,
  columns: 1,
  estimatedRowHeight: 100,
  ...overrides,
});

const totalHeight = ({ segments, spaceAfter }: VirtualWindow, rowHeight: number, gap = 0) =>
  segments.reduce(
    (sum, { start, end, spaceBefore }) =>
      sum + (spaceBefore > 0 ? spaceBefore + gap : 0) + (end - start) * (rowHeight + gap),
    spaceAfter > 0 ? spaceAfter : -gap
  );

const renderedRows = () =>
  screen.queryAllByRole("button").map(button => Number(button.textContent.slice(4)));

describe("computeVirtualWindow", () => {
  it("renders the rows on screen and the overscan below them at the top of a list", () => {
    expect(computeVirtualWindow(list(1000), { top: 0, bottom: 500 }, 3)).toEqual({
      segments: [{ start: 0, end: 8, spaceBefore: 0 }],
      spaceAfter: 992 * 100,
    });
  });

  it("replaces the rows above and below the window with spaces of their height", () => {
    const window = computeVirtualWindow(list(1000), { top: 5000, bottom: 5500 }, 3);

    expect(window).toEqual({
      segments: [{ start: 47, end: 58, spaceBefore: 4700 }],
      spaceAfter: 942 * 100,
    });
    expect(totalHeight(window, 100)).toBe(100_000);
  });

  it("counts the gap between rows in the spaces", () => {
    const window = computeVirtualWindow(list(1000, { gap: 10 }), { top: 0, bottom: 500 }, 3);

    expect(window.segments).toEqual([{ start: 0, end: 8, spaceBefore: 0 }]);
    expect(totalHeight(window, 100, 10)).toBe(1000 * 110 - 10);
  });

  it("works in whole rows of a grid", () => {
    const grid = list(1001, { columns: 4, estimatedRowHeight: 300, gap: 30 });

    const window = computeVirtualWindow(grid, { top: 3300, bottom: 4000 }, 2);

    expect(window).toEqual({
      segments: [{ start: 8 * 4, end: 15 * 4, spaceBefore: 8 * 330 - 30 }],
      spaceAfter: (251 - 15) * 330 - 30,
    });
    // The last row holds one item.
    expect(computeVirtualWindow(grid, { top: 82_000, bottom: 83_000 }, 2)).toEqual({
      segments: [{ start: 246 * 4, end: 1001, spaceBefore: 246 * 330 - 30 }],
      spaceAfter: 0,
    });
  });

  it("follows a resize: a taller viewport and a grid that loses columns", () => {
    const viewport = { top: 3300, bottom: 4000 };
    const taller = computeVirtualWindow(list(1000), { ...viewport, bottom: 5000 }, 3);
    const narrower = computeVirtualWindow(
      list(1000, { columns: 2, estimatedRowHeight: 300 }),
      viewport,
      2
    );

    expect(taller.segments).toEqual([{ start: 30, end: 53, spaceBefore: 3000 }]);
    expect(narrower.segments).toEqual([{ start: 9 * 2, end: 16 * 2, spaceBefore: 9 * 300 }]);
  });

  it("follows a count that changes, such as a filter, even below the scroll position", () => {
    const viewport = { top: 5000, bottom: 5500 };

    expect(computeVirtualWindow(list(20), viewport, 3)).toEqual({
      segments: [{ start: 17, end: 20, spaceBefore: 1700 }],
      spaceAfter: 0,
    });
    expect(computeVirtualWindow(list(0), viewport, 3)).toEqual({ segments: [], spaceAfter: 0 });
  });

  it("uses the measured height of a row and the estimate for the others", () => {
    const measured = list(1000, { rowHeights: new Map([[2, 160]]) });

    const window = computeVirtualWindow(measured, { top: 5000, bottom: 5500 }, 0);

    expect(window.segments).toEqual([{ start: 49, end: 55, spaceBefore: 4960 }]);
  });

  it("gives the same window for any scroll position inside the same rows", () => {
    const windows = [5000, 5020, 5049].map(top =>
      computeVirtualWindow(list(1000), { top, bottom: top + 450 }, 3)
    );

    expect(windows[1]).toEqual(windows[0]);
    expect(windows[2]).toEqual(windows[0]);
    expect(computeVirtualWindow(list(1000), { top: 5051, bottom: 5501 }, 3)).not.toEqual(
      windows[0]
    );
  });

  it("keeps the focused row and the rows either side of it when the screen is elsewhere", () => {
    const window = computeVirtualWindow(list(1000), { top: 5000, bottom: 5500 }, 3, 10);

    expect(window.segments).toEqual([
      { start: 9, end: 12, spaceBefore: 900 },
      { start: 47, end: 58, spaceBefore: 3500 },
    ]);
    expect(totalHeight(window, 100)).toBe(100_000);
  });

  it("extends the window to the row after a focused row at its edge", () => {
    expect(computeVirtualWindow(list(1000), { top: 0, bottom: 500 }, 3, 7).segments).toEqual([
      { start: 0, end: 9, spaceBefore: 0 },
    ]);
  });
});

describe("visibleSpan", () => {
  it("measures the page viewport from the top of the list", () => {
    expect(visibleSpan(200, [], 800)).toEqual({ top: -200, bottom: 600 });
    expect(visibleSpan(-4000, [], 800)).toEqual({ top: 4000, bottom: 4800 });
  });

  it("narrows the viewport to a scrolling element", () => {
    expect(visibleSpan(-1000, [{ top: 100, bottom: 500 }], 800)).toEqual({
      top: 1100,
      bottom: 1500,
    });
    // An element taller than the window, as a container that grows with its content, is cut
    // off by the window.
    expect(visibleSpan(300, [{ top: -50, bottom: 9000 }], 800)).toEqual({
      top: -300,
      bottom: 500,
    });
  });
});

describe("useVirtualWindow", () => {
  let listTop = 0;
  let renders = 0;

  const Rows = ({ count }: { count: number }) => {
    const { ref, window } = useVirtualWindow<HTMLDivElement>({
      count,
      enabled: true,
      estimatedRowHeight: 100,
      overscan: 2,
    });
    renders++;
    return (
      <div ref={ref} data-testid="list">
        {virtualSlots(window).map(slot =>
          slot.kind === "space" ? (
            <div key={slot.key} data-testid="space" />
          ) : (
            <div key={slot.index} {...virtualListItemProps(slot.index, count)}>
              <button type="button">Row {slot.index}</button>
            </div>
          )
        )}
      </div>
    );
  };

  // The list is 300px wide and `top` pixels above the top of a 450px window; nothing else is
  // laid out, so no row is measured and every row keeps the 100px estimate.
  const scrollTo = async (top: number) => {
    listTop = -top;
    fireEvent.scroll(window);
    if ("requestAnimationFrame" in window) {
      await new Promise(resolve => {
        requestAnimationFrame(resolve);
      });
    }
  };

  const innerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");

  beforeEach(() => {
    listTop = 0;
    renders = 0;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ): DOMRect {
      const top = this.dataset["testid"] === "list" ? listTop : 0;
      const width = this.dataset["testid"] === "list" ? 300 : 0;
      return {
        x: 0,
        y: top,
        top,
        bottom: top,
        left: 0,
        right: width,
        width,
        height: 0,
        toJSON: () => ({}),
      };
    });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 450 });
  });

  afterEach(() => {
    if (innerHeight) {
      Object.defineProperty(window, "innerHeight", innerHeight);
    }
  });

  it("renders the rows on screen, and re-renders only when a row enters or leaves", async () => {
    render(<Rows count={1000} />);
    expect(renderedRows()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const settled = renders;

    await act(async () => {
      await scrollTo(30);
    });
    await act(async () => {
      await scrollTo(49);
    });
    expect(renders).toBe(settled);

    await act(async () => {
      await scrollTo(5000);
    });
    expect(renders).toBe(settled + 1);
    expect(renderedRows()).toEqual([48, 49, 50, 51, 52, 53, 54, 55, 56]);
  });

  it("renders the next row once focus reaches the last rendered one", () => {
    render(<Rows count={1000} />);

    act(() => screen.getByText("Row 6").focus());

    expect(renderedRows()).toContain(7);
  });

  it("keeps the focused row in the document after scrolling away from it", async () => {
    render(<Rows count={1000} />);
    const focused = screen.getByText("Row 1");
    act(() => focused.focus());

    await act(async () => {
      await scrollTo(50_000);
    });

    expect(focused).toBeInTheDocument();
    expect(focused).toHaveFocus();
    expect(renderedRows()).toEqual([0, 1, 2, ...Array.from({ length: 9 }, (_, i) => 498 + i)]);
  });

  it("follows a shorter list", async () => {
    const { rerender } = render(<Rows count={1000} />);
    await act(async () => {
      await scrollTo(5000);
    });

    rerender(<Rows count={10} />);

    expect(renderedRows()).toEqual([8, 9]);
  });
});

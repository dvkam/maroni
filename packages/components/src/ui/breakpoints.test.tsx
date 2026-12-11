import { act, render, renderHook, screen } from "@testing-library/react";

import { breakpointForWidth } from "./breakpoints";
import { useBreakpointValue } from "./Hooks";
import { Box, SimpleGrid, Text } from "./Primitives";
import { resolveResponsive, useStyleProps } from "./styleProps";

// Indexes in BREAKPOINTS.
const BASE = 0;
const SM = 1;
const MD = 2;
const LG = 3;
const XL = 4;
const XXL = 5;

describe("breakpointForWidth", () => {
  it("gives each breakpoint from its first pixel on", () => {
    expect(
      [0, 320, 479, 480, 767, 768, 991, 992, 1279, 1280, 1535, 1536, 2560].map(breakpointForWidth)
    ).toEqual([BASE, BASE, BASE, SM, SM, MD, MD, LG, LG, XL, XL, XXL, XXL]);
  });
});

describe("resolveResponsive", () => {
  it("applies a value from its breakpoint upwards", () => {
    const value = { base: "a", md: "b", xl: "c" };
    expect(
      [BASE, SM, MD, LG, XL, XXL].map(breakpoint => resolveResponsive(value, breakpoint))
    ).toEqual(["a", "a", "b", "b", "c", "c"]);
  });

  it("has no value below the narrowest breakpoint given", () => {
    const value = { md: "75px" };
    expect(
      [BASE, SM, MD, LG, XL, XXL].map(breakpoint => resolveResponsive(value, breakpoint))
    ).toEqual([undefined, undefined, "75px", "75px", "75px", "75px"]);
  });

  it("respects a base value and a value for sm", () => {
    const value = { base: "12px", sm: "20px", md: "24px" };
    expect([BASE, SM, MD, LG].map(breakpoint => resolveResponsive(value, breakpoint))).toEqual([
      "12px",
      "20px",
      "24px",
      "24px",
    ]);
  });

  it("reads an array from base up, skipping null, and nothing before its first value", () => {
    expect([BASE, SM, MD, LG].map(breakpoint => resolveResponsive([1, 1, 2], breakpoint))).toEqual([
      1, 1, 2, 2,
    ]);
    expect(
      [BASE, SM, MD, LG].map(breakpoint => resolveResponsive([null, 3, null, 4], breakpoint))
    ).toEqual([undefined, 3, 3, 4]);
  });

  it("takes a plain value at every breakpoint", () => {
    expect(resolveResponsive("plain", BASE)).toBe("plain");
    expect(resolveResponsive("plain", XXL)).toBe("plain");
    expect(resolveResponsive<string>(undefined, MD)).toBeUndefined();
  });
});

/**
 * A window whose width the test sets, with a matchMedia that reports the crossing of a
 * breakpoint to its listeners as a browser does.
 */
const resizableWindow = () => {
  const queries: { minWidth: number; matches: boolean; listeners: Set<() => void> }[] = [];
  const resize = (width: number) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    for (const query of queries) {
      const matches = width >= query.minWidth;
      if (matches !== query.matches) {
        query.matches = matches;
        for (const listener of query.listeners) {
          listener();
        }
      }
    }
  };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (media: string) => {
      const minWidth = Number(/min-width: (\d+)px/.exec(media)?.[1]);
      const query = {
        minWidth,
        matches: window.innerWidth >= minWidth,
        listeners: new Set<() => void>(),
      };
      queries.push(query);
      return {
        media,
        get matches() {
          return query.matches;
        },
        addEventListener: (_type: "change", listener: () => void) => query.listeners.add(listener),
        removeEventListener: (_type: "change", listener: () => void) =>
          query.listeners.delete(listener),
      };
    },
  });
  return {
    resize: (width: number) => {
      act(() => {
        resize(width);
      });
    },
    listenerCount: () => queries.reduce((count, query) => count + query.listeners.size, 0),
  };
};

const jsdomWidth = window.innerWidth;

afterEach(() => {
  Reflect.deleteProperty(window, "matchMedia");
  Object.defineProperty(window, "innerWidth", { configurable: true, value: jsdomWidth });
});

describe("responsive props follow the window", () => {
  it("resolves at the window's breakpoint on the first render", () => {
    const viewport = resizableWindow();
    viewport.resize(390);
    render(
      <Box data-testid="main" paddingTop={{ md: "75px" }} height={{ base: "100%", md: "auto" }} />
    );

    const main = screen.getByTestId("main");
    expect(main.style.paddingTop).toBe("");
    expect(main.style.height).toBe("100%");
  });

  it("changes a style prop when the window crosses a breakpoint, without a remount", () => {
    const viewport = resizableWindow();
    viewport.resize(1280);
    render(
      <Box data-testid="main" paddingTop={{ md: "75px" }} height={{ base: "100%", md: "auto" }} />
    );
    const main = screen.getByTestId("main");
    expect(main.style.paddingTop).toBe("75px");
    expect(main.style.height).toBe("auto");

    viewport.resize(390);
    expect(screen.getByTestId("main")).toBe(main);
    expect(main.style.paddingTop).toBe("");
    expect(main.style.height).toBe("100%");

    viewport.resize(1024);
    expect(screen.getByTestId("main")).toBe(main);
    expect(main.style.paddingTop).toBe("75px");
    expect(main.style.height).toBe("auto");
  });

  it("changes a component's own responsive props, such as a size or columns", () => {
    const viewport = resizableWindow();
    viewport.resize(390);
    render(
      <>
        <Text data-testid="text" size={{ base: "sm", md: "lg" }} />
        <SimpleGrid
          data-testid="grid"
          columns={[1, 2, 3]}
          spacingY={{ base: "18px", md: "30px" }}
        />
      </>
    );
    const text = screen.getByTestId("text");
    const grid = screen.getByTestId("grid");
    const sizeClass = () => [...text.classList].find(name => name.includes("size_")) ?? "";
    expect(sizeClass()).toContain("size_sm");
    expect(grid.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
    expect(grid.style.rowGap).toBe("18px");

    viewport.resize(800);
    expect(sizeClass()).toContain("size_lg");
    expect(grid.style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    expect(grid.style.rowGap).toBe("30px");
  });

  it("gives useBreakpointValue the new value when the window crosses a breakpoint", () => {
    const viewport = resizableWindow();
    viewport.resize(1280);
    const { result } = renderHook(() => useBreakpointValue({ base: true, md: false }));
    expect(result.current).toBe(false);

    viewport.resize(390);
    expect(result.current).toBe(true);
  });

  it("re-renders a component with responsive props only when a breakpoint is crossed", () => {
    const viewport = resizableWindow();
    viewport.resize(800);
    let renders = 0;
    const Probe = () => {
      renders += 1;
      const { style } = useStyleProps({ paddingTop: { md: "75px" } });
      return <div data-testid="probe" style={style} />;
    };
    render(<Probe />);
    const rendersAtStart = renders;

    // Within md: no re-render.
    viewport.resize(900);
    viewport.resize(990);
    expect(renders).toBe(rendersAtStart);

    viewport.resize(700);
    expect(renders).toBe(rendersAtStart + 1);
    expect(screen.getByTestId("probe").style.paddingTop).toBe("");
  });

  it("does not watch the window for a component without responsive props", () => {
    const viewport = resizableWindow();
    viewport.resize(1280);
    let renders = 0;
    const Probe = () => {
      renders += 1;
      const { style } = useStyleProps({ paddingTop: "75px" });
      return <div style={style} />;
    };
    const { unmount } = render(<Probe />);
    const rendersAtStart = renders;
    expect(viewport.listenerCount()).toBe(0);

    viewport.resize(390);
    expect(renders).toBe(rendersAtStart);
    unmount();
  });

  it("stops watching the window once nothing responsive is on screen", () => {
    const viewport = resizableWindow();
    viewport.resize(1280);
    const { unmount } = render(<Box paddingTop={{ md: "75px" }} />);
    expect(viewport.listenerCount()).toBeGreaterThan(0);

    unmount();
    expect(viewport.listenerCount()).toBe(0);
  });
});

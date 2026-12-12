import { Box } from "./Primitives";
import { backgroundImageValue, splitStyleProps } from "./styleProps";
import { render, screen } from "../testUtils";

// jsdom's window is 1024px wide, at the lg breakpoint (an index in BREAKPOINTS).
const JSDOM_BREAKPOINT = 3;

describe("the backgroundImage style prop", () => {
  it.each([
    [
      "an imported asset",
      "/assets/welcome-background-3f2a.png",
      'url("/assets/welcome-background-3f2a.png")',
    ],
    [
      "a picture on another host",
      "https://ipfs.io/ipfs/Qm/a.png",
      'url("https://ipfs.io/ipfs/Qm/a.png")',
    ],
    [
      "a data URL with parentheses in it",
      "data:image/svg+xml,<svg fill='rgb(0,0,0)'/>",
      "url(\"data:image/svg+xml,<svg fill='rgb(0,0,0)'/>\")",
    ],
    ["an address with a quote", 'a"b.png', 'url("a\\"b.png")'],
  ])("wraps %s in url()", (_, value, expected) => {
    expect(backgroundImageValue(value)).toBe(expected);
  });

  it.each([
    ["a gradient", "linear-gradient(180deg, rgba(18, 18, 18, 0) 36.43%, #121212 76.24%)"],
    ["a url()", 'url("/assets/a.png")'],
    ["layers", 'url("/a.png"), radial-gradient(circle, #000, #fff)'],
    ["a variable", "var(--welcome-background)"],
    ["none", "none"],
    ["a global keyword", "inherit"],
  ])("passes %s through as CSS", (_, value) => {
    expect(backgroundImageValue(value)).toBe(value);
  });

  it("resolves both of its names, responsively", () => {
    expect(
      splitStyleProps({ backgroundImage: "/assets/a.png" }, JSDOM_BREAKPOINT).style.backgroundImage
    ).toBe('url("/assets/a.png")');
    expect(
      splitStyleProps({ bgImage: { base: "none", lg: "/assets/b.png" } }, JSDOM_BREAKPOINT).style
        .backgroundImage
    ).toBe('url("/assets/b.png")');
  });

  it("puts the picture of an asset path on the element", () => {
    render(<Box data-testid="welcome" backgroundImage="/assets/welcome.png" />);

    expect(screen.getByTestId("welcome").style.backgroundImage).toBe('url("/assets/welcome.png")');
  });
});

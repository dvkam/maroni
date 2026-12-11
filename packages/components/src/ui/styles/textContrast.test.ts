import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Reads the colours from the stylesheet itself, so that a change to a token or to a surface is
// checked against the text that sits on it, in each theme.
const css = readFileSync(resolve(__dirname, "ui.module.css"), "utf8").replaceAll(
  /\/\*[\s\S]*?\*\//g,
  ""
);

type Declarations = Partial<Record<string, string>>;

/** The declarations of the rule with exactly this selector. */
const rule = (selector: string): Declarations => {
  const start = css.indexOf(`\n${selector} {`);
  if (start === -1) {
    throw new Error(`No rule for ${selector}`);
  }
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries(
    body
      .split(";")
      .map(declaration => declaration.trim())
      .filter(declaration => declaration.includes(":"))
      .map(declaration => {
        const colon = declaration.indexOf(":");
        return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
      })
  );
};

const declared = (declarations: Declarations, property: string): string => {
  const value = declarations[property];
  if (value === undefined) {
    throw new Error(`${property} is not declared`);
  }
  return value;
};

/** A colour as #rrggbb, with the variables it refers to looked up in the given tokens. */
const resolveColor = (value: string, tokens: Declarations): string => {
  const variable = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return variable === undefined ? value : resolveColor(declared(tokens, variable), tokens);
};

/** WCAG 2 relative luminance of a #rrggbb colour. */
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(at => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2 contrast ratio. */
const contrast = (a: string, b: string) => {
  const [first, second] = [luminance(a), luminance(b)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const DESKTOP = ':global(:root[data-app-theme="desktop"])';
const webDark = rule(':global(:root[data-theme="dark"])');
const webLight = { ...webDark, ...rule(':global(:root[data-theme="light"])') };
const desktop = { ...webDark, ...rule(DESKTOP) };
const alert = rule(".alert");
const desktopDialog = rule(`${DESKTOP} .modalPopup`);

const SECONDARY = "var(--maroni-color-text-secondary)";
const WEB_SURFACES = {
  "dialogs, drawers, alerts and cards": "var(--maroni-color-white)",
  page: "var(--maroni-color-bg)",
  "page under its gradient": "var(--maroni-color-bg-mask)",
};

const themes = [
  {
    name: "web light",
    tokens: webLight,
    body: "var(--maroni-color-gray-900)",
    surfaces: WEB_SURFACES,
  },
  {
    name: "web dark",
    tokens: webDark,
    body: "var(--maroni-color-gray-900)",
    surfaces: WEB_SURFACES,
  },
  {
    name: "desktop",
    tokens: desktop,
    body: declared(desktopDialog, "color"),
    surfaces: {
      "dialogs and pages": declared(desktopDialog, "background"),
      drawers: declared(rule(`${DESKTOP} .drawerPopup`), "background"),
      "raised panels": "var(--maroni-color-gray-800)",
      "raised dialogs such as the password change": "var(--maroni-color-gray-700)",
    },
  },
  {
    // A light panel in the dark app, which sets its own text colours.
    name: "desktop alert",
    tokens: { ...desktop, ...rule(`${DESKTOP} .alert`) },
    body: declared(alert, "color"),
    surfaces: { alerts: declared(alert, "background") },
  },
];

const AA_TEXT = 4.5;
// Secondary text is told apart from body text, not only readable.
const QUIETER_BY = 1.5;

describe("text colours against the surfaces they sit on", () => {
  describe.each(themes)("$name", ({ tokens, body, surfaces }) => {
    const bodyColor = resolveColor(body, tokens);
    const secondaryColor = resolveColor(SECONDARY, tokens);

    it.each(Object.entries(surfaces))("reach AA on %s", (_, surface) => {
      const surfaceColor = resolveColor(surface, tokens);
      const secondary = contrast(secondaryColor, surfaceColor);
      const bodyContrast = contrast(bodyColor, surfaceColor);

      expect(secondary).toBeGreaterThanOrEqual(AA_TEXT);
      expect(bodyContrast).toBeGreaterThanOrEqual(AA_TEXT);
      expect(secondary).toBeLessThan(bodyContrast);
    });

    it("keep secondary text visibly quieter than body text", () => {
      expect(contrast(secondaryColor, bodyColor)).toBeGreaterThanOrEqual(QUIETER_BY);
    });
  });
});

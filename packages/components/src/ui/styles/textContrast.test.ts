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

const channels = (hex: string) =>
  [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255);

const toHex = (values: number[]) =>
  `#${values
    .map(value =>
      Math.round(value * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;

/**
 * A colour as #rrggbb, with the variables it refers to looked up in the given tokens. A
 * `color-mix(in srgb, A n%, B)` is mixed as the browser mixes it, channel by channel.
 */
const resolveColor = (value: string, tokens: Declarations): string => {
  const variable = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (variable !== undefined) {
    return resolveColor(declared(tokens, variable), tokens);
  }
  const mix = /^color-mix\(in srgb, (.+) ([\d.]+)%, (.+)\)$/.exec(value);
  if (mix !== null) {
    const [, first = "", share = "0", second = ""] = mix;
    const weight = Number(share) / 100;
    const a = channels(resolveColor(first, tokens));
    const b = channels(resolveColor(second, tokens));
    return toHex(a.map((channel, index) => channel * weight + (b[index] ?? 0) * (1 - weight)));
  }
  return value;
};

const linear = (channel: number) =>
  channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** WCAG 2 relative luminance of a #rrggbb colour. */
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = channels(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The hue of a #rrggbb colour in OKLCH, in degrees. */
const oklchHue = (hex: string) => {
  const [r = 0, g = 0, b = 0] = channels(hex).map(linear);
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  const a = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
  const bAxis = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
  return ((Math.atan2(bAxis, a) * 180) / Math.PI + 360) % 360;
};

const hueDistance = (first: number, second: number) => {
  const distance = Math.abs(first - second) % 360;
  return Math.min(distance, 360 - distance);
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

const DESKTOP_SURFACES = {
  "dialogs and pages": declared(desktopDialog, "background"),
  drawers: declared(rule(`${DESKTOP} .drawerPopup`), "background"),
  "raised panels and toasts": "var(--maroni-color-gray-800)",
  "raised dialogs such as the password change": "var(--maroni-color-gray-700)",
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
    surfaces: DESKTOP_SURFACES,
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

const WARNING = "var(--maroni-color-warning)";
const ERROR = "var(--maroni-color-error)";
const SUCCESS = "var(--maroni-color-success)";
const warningAlert = declared(rule(".alertStatus_warning"), "background");
// Icons and borders need 3:1 against what they sit on (WCAG 1.4.11).
const AA_NON_TEXT = 3;
// Amber and red sit about 45° apart in OKLCH; less and a warning reads as an error.
const HUE_APART = 30;

/**
 * Where each theme shows the status roles: as text and icons on cards, dialogs and alerts (and in
 * a warning alert, on its tint), as icons and borders anywhere else.
 */
const statusThemes = [
  {
    name: "web light",
    tokens: webLight,
    text: {
      "dialogs, drawers, alerts and cards": "var(--maroni-color-white)",
      "a warning alert": warningAlert,
    },
    nonText: {
      page: "var(--maroni-color-bg)",
      "page under its gradient": "var(--maroni-color-bg-mask)",
    },
  },
  {
    name: "web dark",
    tokens: webDark,
    text: {
      "dialogs, drawers, alerts and cards": "var(--maroni-color-white)",
      "a warning alert": warningAlert,
    },
    nonText: {
      page: "var(--maroni-color-bg)",
      "page under its gradient": "var(--maroni-color-bg-mask)",
    },
  },
  {
    name: "desktop",
    tokens: desktop,
    text: DESKTOP_SURFACES,
    nonText: {},
  },
  {
    name: "desktop alert",
    tokens: { ...desktop, ...rule(`${DESKTOP} .alert`) },
    text: { alerts: declared(alert, "background"), "a warning alert": warningAlert },
    nonText: {},
  },
];

/** The colours of `roles` that miss `minimum` on the surface, with their ratio. */
const below = (
  roles: Record<string, string>,
  surface: string,
  tokens: Declarations,
  minimum: number
) => {
  const surfaceColor = resolveColor(surface, tokens);
  return Object.entries(roles).flatMap(([role, value]) => {
    const color = resolveColor(value, tokens);
    const ratio = contrast(color, surfaceColor);
    return ratio < minimum ? [`${role} ${color} on ${surfaceColor}: ${ratio.toFixed(2)}`] : [];
  });
};

describe("status colours", () => {
  describe.each(statusThemes)("$name", ({ tokens, text, nonText }) => {
    const roles = { warning: WARNING, error: ERROR, success: SUCCESS, secondary: SECONDARY };

    it.each(Object.entries(text))("read as text on %s", (_, surface) => {
      expect(below(roles, surface, tokens, AA_TEXT)).toEqual([]);
    });

    it.each(Object.entries(nonText))("show as icons and borders on %s", (_, surface) => {
      expect(below(roles, surface, tokens, AA_NON_TEXT)).toEqual([]);
    });

    it("tell a warning from an error by hue", () => {
      expect(
        hueDistance(oklchHue(resolveColor(WARNING, tokens)), oklchHue(resolveColor(ERROR, tokens)))
      ).toBeGreaterThanOrEqual(HUE_APART);
    });
  });

  // The web app's offline banner is the warning colour with the theme's "white" on it.
  it.each([
    ["web light", webLight],
    ["web dark", webDark],
  ])("keep the text of a warning banner readable, %s", (_, tokens) => {
    expect(
      contrast(resolveColor("var(--maroni-color-white)", tokens), resolveColor(WARNING, tokens))
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

describe("the theme defaults that mark a control out", () => {
  // Both sit on dialogs, pages, drawers and raised panels; the raised dialogs' lighter grey, where
  // neither is used, would leave them a hair under 3:1.
  it("keep the desktop's outline and the track of a switch that is off at 3:1 on their surfaces", () => {
    const outline = declared(
      rule(`${DESKTOP} .buttonVariant_outline:not(:disabled)`),
      "border-color"
    );
    const track = declared(rule(`${DESKTOP} .switchRoot:not([data-checked])`), "background");
    const surfaces = [
      DESKTOP_SURFACES["dialogs and pages"],
      DESKTOP_SURFACES.drawers,
      DESKTOP_SURFACES["raised panels and toasts"],
    ];
    for (const surface of surfaces) {
      expect(below({ outline, track }, surface, desktop, AA_NON_TEXT)).toEqual([]);
    }
    const thumb = declared(rule(".switchThumb"), "background");
    expect(below({ thumb }, track, desktop, AA_NON_TEXT)).toEqual([]);
  });

  it("keep a desktop field's focus border at 3:1 on the field and on its resting border", () => {
    const fields = rule(`${DESKTOP} .input,\n${DESKTOP} .textarea,\n${DESKTOP} .select`);
    const focus = {
      focus: declared(
        rule(
          `${DESKTOP} .input:focus-visible,\n${DESKTOP} .textarea:focus-visible,\n${DESKTOP} .select:focus-visible`
        ),
        "border-color"
      ),
    };
    expect(below(focus, declared(fields, "background"), desktop, AA_NON_TEXT)).toEqual([]);
    expect(below(focus, declared(fields, "border-color"), desktop, AA_NON_TEXT)).toEqual([]);
  });

  // The embedded app shows the web's light theme.
  it("keep the border of the embedded app's primary button at 3:1 on its white dialog", () => {
    const primary = rule(
      ':global(:root[data-app-theme="embed"]) .buttonVariant_primary:not(:disabled)'
    );
    const border = declared(primary, "border").replace(/^[\d.]+px solid /, "");
    expect(below({ border }, declared(primary, "background"), webLight, AA_NON_TEXT)).toEqual([]);
  });

  it.each([
    ["web light", webLight],
    ["web dark", webDark],
  ])(
    "keep the text of the web's default button and of explained steps readable, %s",
    (_, tokens) => {
      const solid = rule(".buttonVariant_solid");
      const step = rule(".listVariant_explanation > li");
      expect(
        below({ solid: declared(solid, "color") }, declared(solid, "background"), tokens, AA_TEXT)
      ).toEqual([]);
      expect(
        below({ step: declared(step, "color") }, declared(step, "background"), tokens, AA_TEXT)
      ).toEqual([]);
    }
  );
});

describe("the text of a hovered outlined button", () => {
  it.each([
    ["web light", webLight],
    ["web dark", webDark],
  ])("reads on every surface, %s", (_, tokens) => {
    const hover = resolveColor(
      declared(rule(".buttonVariant_tertiary:hover:not(:disabled)"), "color"),
      tokens
    );
    for (const surface of Object.values(WEB_SURFACES)) {
      expect(below({ hover }, surface, tokens, AA_TEXT)).toEqual([]);
    }
  });
});

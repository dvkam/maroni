import { type Locator, type Page } from "@playwright/test";

import { GALLERY_APPS, type GalleryTheme, galleryEntries } from "../apps";
import { type Shot, entryStates, openState, screenshot, settle } from "../capture";
import { colorsOf, contrast, resolvedColor } from "../layout";
import { expect, test } from "../test";

const THEMES = ["light", "dark"] as const;
const AA_TEXT = 4.5;
const PICKED_FROM_A_MENU = "On a phone the import method is picked from a menu, not from tabs.";

/**
 * Looks of the web theme's buttons (ui.module.css in packages/components), named by the theme's
 * colour variables. A button that names no variant is the solid one on the web, as the web theme
 * of the earlier component library made it: a light grey fill inside a thin border of its text
 * colour. `border` is the colour of a 1px border; "none" is no border at all.
 */
type Look = { readonly background?: string; readonly color?: string; readonly border?: string };

const LOOKS = {
  solid: {
    background: "var(--maroni-color-gray-100)",
    color: "var(--maroni-color-gray-800)",
    border: "var(--maroni-color-gray-800)",
  },
  // A default button whose screen takes its border away and sets its own text colour.
  "solid fill": { background: "var(--maroni-color-gray-100)", border: "none" },
  primary: { background: "var(--maroni-color-blue-dark)", color: "#ffffff" },
  disabled: { background: "var(--maroni-color-gray-100)", color: "var(--maroni-color-gray-300)" },
  "icon solid": { background: "var(--maroni-color-gray-100)", border: "none" },
} as const satisfies Record<string, Look>;

type LookName = keyof typeof LOOKS;

const looksOf = async (button: Locator) =>
  button.evaluate(element => {
    const style = getComputedStyle(element);
    return {
      background: style.backgroundColor,
      color: style.color,
      borderWidth: style.borderTopWidth,
      borderColor: style.borderTopColor,
      className: element.getAttribute("class") ?? "",
    };
  });

const expectLook = async (page: Page, button: Locator, name: LookName, what: string) => {
  const look: Look = LOOKS[name];
  if (name === "disabled") {
    await expect(button, what).toBeDisabled();
  } else {
    await expect(button, what).toBeEnabled();
  }
  const shown = await looksOf(button);
  if (look.background !== undefined) {
    expect(shown.background, `${what}: background`).toBe(
      await resolvedColor(page, look.background)
    );
  }
  if (look.color !== undefined) {
    expect(shown.color, `${what}: text`).toBe(await resolvedColor(page, look.color));
  }
  if (look.border === "none") {
    expect(shown.borderWidth, `${what}: border`).toBe("0px");
  } else if (look.border !== undefined) {
    expect(shown.borderWidth, `${what}: border`).toBe("1px");
    expect(shown.borderColor, `${what}: border`).toBe(await resolvedColor(page, look.border));
  }
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();

/** Buttons that name no variant, or that name one in place of the default, by screen. */
const CASES: readonly {
  entry: string;
  state: string;
  buttons: readonly (readonly [name: string, look: LookName])[];
}[] = [
  { entry: "earn/notices", state: "delegate", buttons: [["Continue", "solid"]] },
  { entry: "earn/notices", state: "change-delegate", buttons: [["I understand", "solid"]] },
  { entry: "earn/notices", state: "stake", buttons: [["Continue", "disabled"]] },
  { entry: "earn/notices", state: "unstake", buttons: [["I understand", "solid"]] },
  {
    entry: "wallet-connect/session-proposal",
    state: "default",
    buttons: [
      ["Reject", "solid"],
      ["Approve", "disabled"],
    ],
  },
  {
    entry: "settings/network-menu",
    state: "custom-network",
    buttons: [["Network actions", "icon solid"]],
  },
];

for (const theme of THEMES) {
  for (const { entry, state, buttons } of CASES) {
    test(`${entry} ${state}, ${theme}: the buttons look as the web theme makes them`, async ({
      page,
      galleryApp,
      gallerySize,
    }) => {
      const shot: Shot = { entry, state, theme, size: gallerySize };
      await openState(
        page,
        galleryApp,
        shot,
        buttons.map(([name]) => name)
      );
      await settle(page);
      await screenshot(page, { ...shot, state: `${state}-buttons` });
      for (const [name, look] of buttons) {
        await expectLook(page, button(page, name), look, `"${name}" on ${entry} ${state}`);
      }
    });
  }

  test(`a connection request has one primary action, Approve, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = {
      entry: "wallet-connect/session-proposal",
      state: "default",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Approve"]);
    const waiting = await looksOf(button(page, "Approve"));
    await page.getByLabel("Select Account", { exact: true }).fill("Main account");
    await page.mouse.move(0, 0);
    await settle(page);
    await screenshot(page, { ...shot, state: "account-chosen" });
    // The waiting Approve is the primary button, greyed out until an account is chosen.
    expect(waiting.className).toMatch(/buttonVariant_primary/);
    await expectLook(page, button(page, "Approve"), "primary", "Approve with an account chosen");
    await expectLook(page, button(page, "Reject"), "solid", "Reject beside it");
    const [reject, approve] = await Promise.all([
      button(page, "Reject").boundingBox(),
      button(page, "Approve").boundingBox(),
    ]);
    expect(reject?.height, "the two buttons are as high").toBe(approve?.height);
    expect(
      (approve?.x ?? 0) - ((reject?.x ?? 0) + (reject?.width ?? 0)),
      "the space between Reject and Approve"
    ).toBeGreaterThanOrEqual(8);
  });

  test(`the lock screen's social sign-in is a grey solid pill, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = {
      entry: "lock-screen/session-login",
      state: "social",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Sign in with Google"]);
    await settle(page);
    await screenshot(page, { ...shot, state: "social-button" });
    await expectLook(
      page,
      page.getByTestId("social-login-button"),
      "solid fill",
      "Sign in with Google"
    );
  });

  test(`a chosen backup file shows its name on a grey bar, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    test.skip(gallerySize.isPhone, PICKED_FROM_A_MENU);
    const shot: Shot = {
      entry: "onboarding/import-wallet",
      state: "no-wallet",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Backup"]);
    await page.getByRole("tab", { name: "Backup", exact: true }).click();
    await page.getByTestId("file-input").setInputFiles({
      name: "maroni-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    const fileName = button(page, "maroni-backup.json");
    await expect(fileName).toBeVisible();
    await settle(page);
    await screenshot(page, { ...shot, state: "backup-file-chosen" });
    await expectLook(page, fileName, "solid fill", "the chosen file's name");
  });

  test(`the Ledger steps sit on grey cards with readable text, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    test.skip(gallerySize.isPhone, PICKED_FROM_A_MENU);
    const shot: Shot = {
      entry: "onboarding/import-wallet",
      state: "with-wallet",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Ledger"]);
    await page.getByRole("tab", { name: "Ledger", exact: true }).click();
    const step = page.getByRole("listitem").filter({ hasText: "Unlock your ledger" });
    await expect(step).toBeVisible();
    await settle(page);
    await screenshot(page, { ...shot, state: "ledger-steps" });
    const shown = await step.evaluate(element => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, color: style.color, radius: style.borderRadius };
    });
    expect(shown.background, "the step's card").toBe(
      await resolvedColor(page, "var(--maroni-color-gray-100)")
    );
    expect(shown.color, "the step's text").toBe(
      await resolvedColor(page, "var(--maroni-color-text-secondary)")
    );
    expect(shown.radius).toBe("6px");
    const text = await colorsOf(step);
    expect(contrast(text.color, text.background), "the step's text").toBeGreaterThanOrEqual(
      AA_TEXT
    );
  });

  test(`the address to copy stays a chip of its own, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    const shot: Shot = {
      entry: "accounts/social-account-info",
      state: "not-backed-up",
      theme,
      size: gallerySize,
    };
    await openState(page, galleryApp, shot, ["Account info"]);
    const copy = page.getByRole("button", { name: /^Copy address/ });
    await expect(copy).toBeVisible();
    await settle(page);
    const shown = await looksOf(copy);
    expect(shown.className, "the copy button").toMatch(/buttonVariant_ghost/);
    expect(shown.borderWidth, "the copy button's border").toBe("0px");
    expect(shown.background, "the copy button's fill").not.toBe("rgba(0, 0, 0, 0)");
  });
}

// The variants that paint a background of their own (ui.module.css in packages/components).
const FILLED = [
  "primary",
  "secondary",
  "warning",
  "alert",
  "solid",
  "socialLogin",
  "circle",
  "circle_without_color",
  "circle_without_hover_color",
  "iconButtonSolid",
  "tag",
  "inputElement",
];

/**
 * What is wrong with the buttons on the screen: a button of the shared layer with no variant, an
 * enabled filled one with no background, or a disabled one that stands out more than the
 * theme's disabled look, in its background (over what is behind it) or its text. In the light
 * theme standing out is being darker than the disabled grey; in the dark theme, being lighter.
 */
const buttonProblems = async (page: Page, theme: GalleryTheme) =>
  page.evaluate(
    ({ filled, disabledBackground, disabledText, darkTheme }) => {
      // The numbers of an rgb() or rgba() colour as getComputedStyle writes it.
      const number = /[\d.]+/g;
      const channels = (color: string): number[] => (color.match(number) ?? []).map(Number);
      const luminance = (color: string) => {
        const [r = 0, g = 0, b = 0] = channels(color)
          .slice(0, 3)
          .map(value => {
            const channel = value / 255;
            return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      // The background a button shows: its own over the nearest one behind it that is opaque.
      const shownBackground = (element: Element): string => {
        const own = getComputedStyle(element).backgroundColor;
        const [r = 0, g = 0, b = 0, alpha = 1] = channels(own);
        if (alpha >= 1) {
          return own;
        }
        const behind =
          element.parentElement === null
            ? getComputedStyle(document.body).backgroundColor
            : shownBackground(element.parentElement);
        const [br = 0, bg = 0, bb = 0] = channels(behind);
        const mix = (top: number, bottom: number) => Math.round(top * alpha + bottom * (1 - alpha));
        return `rgb(${mix(r, br)}, ${mix(g, bg)}, ${mix(b, bb)})`;
      };
      const tokens = new Map(
        [disabledBackground, disabledText].map(token => {
          const probe = document.createElement("span");
          probe.style.color = `var(${token})`;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return [token, luminance(color)];
        })
      );
      const standsOut = (shown: number, token: string) => {
        const limit = tokens.get(token) ?? 0;
        return darkTheme ? shown > limit + 0.001 : shown < limit - 0.001;
      };
      // The name a CSS module class was written with. The gallery build names the shared layer's
      // classes `maroni_<name>_<hash>` from its package build, or `_<name>_<hash>_<line>` from
      // its source, as it does a screen's own.
      const prefix = /^(?:maroni)?_/;
      const suffix = /_[A-Za-z0-9-]+_\d+$|_[A-Za-z0-9-]+$/;
      const moduleName = (className: string) => className.replace(prefix, "").replace(suffix, "");
      const problems: string[] = [];
      for (const element of document.querySelectorAll<HTMLButtonElement>("button")) {
        const box = element.getBoundingClientRect();
        const names = [...element.classList].map(moduleName);
        if (box.width === 0 || !names.includes("button")) {
          continue;
        }
        const label = (element.getAttribute("aria-label") ?? element.textContent).trim();
        const variant = names
          .find(name => name.startsWith("buttonVariant_"))
          ?.replace(/^buttonVariant_/, "");
        // A menu's trigger takes the button class without a variant of its own.
        if (variant === undefined && !element.hasAttribute("aria-haspopup")) {
          problems.push(`"${label}" names no variant`);
        }
        // A background the screen gives the button itself, in a class of its own or in a style
        // prop, is its own choice.
        const ownBackground =
          names.some(name => name !== "styled" && !name.startsWith("button")) ||
          element.style.background !== "" ||
          element.style.backgroundColor !== "";
        const style = getComputedStyle(element);
        if (!element.disabled) {
          if (
            variant !== undefined &&
            filled.includes(variant) &&
            !ownBackground &&
            channels(style.backgroundColor)[3] === 0
          ) {
            problems.push(`"${label}" (${variant}) has no background`);
          }
          continue;
        }
        if (standsOut(luminance(shownBackground(element)), disabledBackground)) {
          problems.push(
            `disabled "${label}" has a background that stands out from the disabled one`
          );
        }
        if (standsOut(luminance(style.color), disabledText)) {
          problems.push(`disabled "${label}" has text that stands out from the disabled text`);
        }
      }
      return problems;
    },
    {
      filled: FILLED,
      disabledBackground: "--maroni-color-gray-100",
      disabledText: "--maroni-color-gray-300",
      darkTheme: theme === "dark",
    }
  );

for (const entry of galleryEntries(GALLERY_APPS.web)) {
  test(`${entry}: every button has a variant, a filled one a fill, a disabled one the disabled look`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    test.skip(gallerySize.isPhone, "The theme's looks are the same at every width.");
    const { states } = await entryStates(page, galleryApp, entry);
    for (const theme of THEMES) {
      for (const state of states) {
        await openState(page, galleryApp, { entry, state: state.name, theme }, state.texts);
        await settle(page);
        expect(await buttonProblems(page, theme), `${entry} ${state.name}, ${theme}`).toEqual([]);
      }
    }
  });
}

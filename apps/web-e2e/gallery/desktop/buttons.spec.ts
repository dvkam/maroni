import { type Locator, type Page } from "@playwright/test";

import { GALLERY_APPS, galleryEntries } from "../apps";
import { type Shot, entryStates, openState, screenshot, settle } from "../capture";
import { resolvedColor } from "../layout";
import { expect, test } from "../test";

// The looks of the desktop theme's buttons (ui.module.css in packages/components), named by the
// theme's colour variables. A button that names no variant is a primary one on the desktop, at
// the desktop's medium size, as the desktop theme of the earlier component library made it.
const LOOKS = {
  // Black on the desktop's light blue stands 7:1, where white stood 3:1.
  primary: { background: "var(--maroni-color-blue)", color: "var(--maroni-color-black)" },
  tertiary: { background: "transparent", color: "var(--maroni-color-white)" },
  // Disabled, a filled button keeps its shape in the theme's dark grey; an outlined one loses its
  // fill and its text drops to the same muted grey.
  "disabled filled": {
    background: "var(--maroni-color-gray-500)",
    color: "var(--maroni-color-gray-450)",
  },
  "disabled outlined": { background: "transparent", color: "var(--maroni-color-gray-450)" },
  // The side menu's update button sets its own colours (UpdateAppButton.tsx).
  update: { background: "var(--maroni-color-green)", color: "var(--maroni-color-black)" },
} as const;

type Look = keyof typeof LOOKS;

const looksOf = async (button: Locator) =>
  button.evaluate(element => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, color: style.color };
  });

const expectLook = async (page: Page, button: Locator, look: Look, what: string) => {
  const expected = {
    background: await resolvedColor(page, LOOKS[look].background),
    color: await resolvedColor(page, LOOKS[look].color),
  };
  if (look.startsWith("disabled")) {
    await expect(button, what).toBeDisabled();
  } else {
    await expect(button, what).toBeEnabled();
  }
  expect(await looksOf(button), `${what}, ${look}`).toEqual(expected);
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();

/** The buttons that named no variant, each with the look it is meant to have, by screen. */
const CASES: readonly {
  entry: string;
  state: string;
  buttons: readonly (readonly [name: string, look: Look])[];
}[] = [
  {
    entry: "batch/page",
    state: "three-transfers",
    buttons: [
      ["Send", "primary"],
      ["Buy Tez", "tertiary"],
    ],
  },
  { entry: "operations/page", state: "no-operations", buttons: [["Send", "primary"]] },
  { entry: "welcome/screen", state: "default", buttons: [["Get started", "primary"]] },
  { entry: "onboarding/steps", state: "eula", buttons: [["Continue", "disabled filled"]] },
  {
    entry: "onboarding/steps",
    state: "connect-or-create",
    buttons: [
      ["Create a new Account", "primary"],
      ["I already have a wallet", "tertiary"],
    ],
  },
  { entry: "onboarding/steps", state: "notice", buttons: [["I understand", "primary"]] },
  {
    entry: "onboarding/steps",
    state: "record-seed-phrase",
    buttons: [["OK, I've recorded it", "primary"]],
  },
  {
    entry: "onboarding/steps",
    state: "verify-seed-phrase",
    buttons: [["Continue", "disabled filled"]],
  },
  { entry: "onboarding/steps", state: "name-account", buttons: [["Continue", "primary"]] },
  { entry: "onboarding/steps", state: "master-password", buttons: [["Submit", "disabled filled"]] },
  {
    entry: "onboarding/steps",
    state: "connect-options",
    buttons: [["Import with Seed Phrase", "primary"]],
  },
  {
    entry: "onboarding/steps",
    state: "import-seed-phrase",
    buttons: [["Continue", "disabled filled"]],
  },
  { entry: "onboarding/steps", state: "derivation-path", buttons: [["Continue", "primary"]] },
  { entry: "onboarding/steps", state: "secret-key", buttons: [["Continue", "disabled filled"]] },
  {
    entry: "onboarding/steps",
    state: "backup-file",
    buttons: [["Import Wallet", "disabled filled"]],
  },
  { entry: "onboarding/steps", state: "ledger", buttons: [["Export Public Key", "primary"]] },
  { entry: "nfts/gallery", state: "none", buttons: [["Buy your first NFT", "primary"]] },
  { entry: "send/success", state: "submitted", buttons: [["See All Operations", "primary"]] },
  {
    entry: "send/tez-form",
    state: "empty",
    buttons: [
      ["Preview", "disabled filled"],
      ["Add to batch", "disabled outlined"],
    ],
  },
  { entry: "earn/notices", state: "delegate", buttons: [["Continue", "primary"]] },
  { entry: "earn/notices", state: "stake", buttons: [["Continue", "disabled filled"]] },
  { entry: "earn/notices", state: "unstake", buttons: [["I understand", "primary"]] },
  { entry: "activity-export/dialog", state: "one-account", buttons: [["Export", "primary"]] },
  { entry: "update/notice", state: "announced", buttons: [["Open release page", "update"]] },
  { entry: "update/notice", state: "downloaded", buttons: [["Update Maroni", "update"]] },
];

for (const { entry, state, buttons } of CASES) {
  test(`${entry} ${state}: the buttons that name no variant look as meant`, async ({
    page,
    galleryApp,
  }) => {
    await openState(
      page,
      galleryApp,
      { entry, state, theme: "desktop" },
      buttons.map(([name]) => name)
    );
    await settle(page);
    for (const [name, look] of buttons) {
      await expectLook(page, button(page, name), look, `"${name}" on ${entry} ${state}`);
    }
  });
}

test("the top bar's Send is a medium button, as high as Buy Tez next to it", async ({
  page,
  galleryApp,
}) => {
  await openState(
    page,
    galleryApp,
    { entry: "batch/page", state: "three-transfers", theme: "desktop" },
    ["Send"]
  );
  const heights = await Promise.all(
    ["Send", "Buy Tez"].map(async name => (await button(page, name).boundingBox())?.height)
  );
  // The desktop theme's medium button (ui.module.css).
  expect(heights).toEqual([38, 38]);
});

test("the Continue of the terms is a primary button once they are accepted", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot: Shot = {
    entry: "onboarding/steps",
    state: "eula",
    theme: "desktop",
    size: gallerySize,
  };
  await openState(page, galleryApp, shot, ["Accept to Continue"]);
  await page.getByRole("checkbox").check();
  await settle(page);
  await screenshot(page, { ...shot, state: "eula-accepted" });
  await expectLook(
    page,
    button(page, "Continue"),
    "primary",
    "Continue once the terms are accepted"
  );
});

test("the account drawer's empty NFTs tab and its Earn tab show their actions as buttons", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  const shot: Shot = {
    entry: "home/accounts",
    state: "two-accounts",
    theme: "desktop",
    size: gallerySize,
  };
  await openState(page, galleryApp, shot, ["Main account"]);
  await page.getByTestId("account-tile-container").first().click();

  await page.getByTestId("account-card-nfts-tab").click();
  const buyNft = button(page, "Buy your first NFT");
  await expect(buyNft).toBeVisible();
  await settle(page);
  await screenshot(page, { ...shot, state: "drawer-no-nfts" });
  const nftsLook = await looksOf(buyNft);

  await page.getByTestId("account-card-earn-tab").click();
  await expect(button(page, "Delegate")).toBeVisible();
  await settle(page);
  await screenshot(page, { ...shot, state: "drawer-earn" });
  await expectLook(page, button(page, "Delegate"), "primary", "Delegate in the Earn tab");
  await expectLook(
    page,
    button(page, "Stake"),
    "disabled filled",
    "Stake before a baker is chosen"
  );
  // The NFTs tab's call to action has the look Delegate has.
  expect(nftsLook, "the empty NFTs tab's call to action").toEqual(
    await looksOf(button(page, "Delegate"))
  );
});

// The variants that paint a background of their own (ui.module.css in packages/components).
const FILLED = [
  "primary",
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
 * enabled filled one with no background, or a disabled one lighter than the theme's disabled
 * look, in its background (over what is behind it) or its text.
 */
const buttonProblems = async (page: Page) =>
  page.evaluate(
    ({ filled, disabledBackground, disabledText }) => {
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
      const problems: string[] = [];
      for (const element of document.querySelectorAll<HTMLButtonElement>("button")) {
        const box = element.getBoundingClientRect();
        const classes = [...element.classList];
        if (box.width === 0 || !classes.some(className => className.startsWith("maroni_button_"))) {
          continue;
        }
        const label = (element.getAttribute("aria-label") ?? element.textContent).trim();
        const variant = classes
          .find(className => className.startsWith("maroni_buttonVariant_"))
          ?.replace(/^maroni_buttonVariant_/, "")
          .replace(/_[^_]+$/, "");
        // A menu's trigger takes the button class without a variant of its own.
        if (variant === undefined && !element.hasAttribute("aria-haspopup")) {
          problems.push(`"${label}" names no variant`);
        }
        // A background the screen gives the button itself, in a class of its own or in a style
        // prop, is its own choice.
        const ownBackground =
          classes.some(className => !className.startsWith("maroni_")) ||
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
        if (luminance(shownBackground(element)) > (tokens.get(disabledBackground) ?? 0) + 0.001) {
          problems.push(`disabled "${label}" has a background lighter than the disabled one`);
        }
        if (luminance(style.color) > (tokens.get(disabledText) ?? 0) + 0.001) {
          problems.push(`disabled "${label}" has text lighter than the disabled text`);
        }
      }
      return problems;
    },
    {
      filled: FILLED,
      disabledBackground: "--maroni-color-gray-500",
      disabledText: "--maroni-color-gray-450",
    }
  );

for (const entry of galleryEntries(GALLERY_APPS.desktop)) {
  test(`${entry}: every button has a variant, a filled one a fill, a disabled one the disabled look`, async ({
    page,
    galleryApp,
  }) => {
    const { states } = await entryStates(page, galleryApp, entry);
    for (const state of states) {
      await openState(
        page,
        galleryApp,
        { entry, state: state.name, theme: "desktop" },
        state.texts
      );
      await settle(page);
      expect(await buttonProblems(page), `${entry} ${state.name}`).toEqual([]);
    }
  });
}

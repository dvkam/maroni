import { type Locator, type Page, expect } from "@playwright/test";

import { type MaroniApi } from "../../../packages/components/src/utils/maroniUi";

declare global {
  interface Window {
    readonly maroniApi: MaroniApi;
  }
}

// What a person can operate on a screen, chosen independently of the catalog's own selector in
// packages/components/src/utils/maroniUi.ts, so the check compares two views of the screen.
const CONTROLS = [
  "a[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  "form",
  '[contenteditable]:not([contenteditable="false"])',
  "[data-maroni-control]",
  ...["button", "checkbox", "link", "menuitem", "option", "radio", "switch", "tab", "textbox"].map(
    role => `[role="${role}"]`
  ),
].join(",");

// Content behind an open modal is aria-hidden: no person or agent can reach it.
const UNREACHABLE = '[hidden],[aria-hidden="true"],[inert]';

const uncataloged = async (page: Page) =>
  page.evaluate(
    ({ controls, unreachable }) => {
      const cataloged = new Set(window.maroniApi.list().map(control => control.id));
      const onScreen = [...document.querySelectorAll(controls)].filter(
        element =>
          element.checkVisibility({ visibilityProperty: true }) &&
          element.closest(unreachable) === null
      );
      const missing = onScreen
        .filter(element => !cataloged.has(element.getAttribute("data-maroni-control-id") ?? ""))
        .map(element => {
          // Tag and name only: never the value of a field, which may be a seed phrase word.
          const name =
            element.getAttribute("aria-label") ??
            element.getAttribute("data-maroni-control") ??
            element.textContent.trim().slice(0, 40);
          return `<${element.localName}> ${name}`;
        });
      return { controls: onScreen.length, missing };
    },
    { controls: CONTROLS, unreachable: UNREACHABLE }
  );

/**
 * Checks that `window.maroniApi` catalogs every control on the current screen, so an agent that
 * drives the app through the catalog can reach everything a person can. The catalog is a
 * snapshot, so the check is retried until the screen has settled.
 */
export const expectFullyCataloged = async (page: Page, screen: string) => {
  let controls = 0;
  await expect
    .poll(
      async () => {
        const result = await uncataloged(page);
        controls = result.controls;
        return result.missing;
      },
      { message: `every control on the ${screen} screen is in window.maroniApi.list()` }
    )
    .toEqual([]);
  expect(controls, `controls on the ${screen} screen`).toBeGreaterThan(0);
};

/**
 * Finds a control through the catalog and returns a Playwright locator for it, for the few
 * controls that have no role or accessible name to find them by. Acting on the locator goes
 * through Playwright's own checks and trusted input, unlike `maroniApi.invoke`.
 */
export const catalogControl = async (page: Page, label: string): Promise<Locator> => {
  let ids: string[] = [];
  await expect
    .poll(
      async () => {
        ids = await page.evaluate(
          wanted =>
            window.maroniApi
              .list()
              .filter(control => control.visible && control.label === wanted)
              .map(control => control.id),
          label
        );
        return ids.length;
      },
      { message: `one visible control labelled "${label}" in window.maroniApi.list()` }
    )
    .toBe(1);
  const selector = await page.evaluate(id => window.maroniApi.target(id), ids[0] ?? "");
  if (selector === null) {
    throw new Error(`The control labelled "${label}" left the screen`);
  }
  return page.locator(selector);
};

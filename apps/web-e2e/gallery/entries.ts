import { type Page } from "@playwright/test";

import { GALLERY_APPS, type GalleryAppName, type GallerySize, galleryEntries } from "./apps";
import { captureState, entryStates, settle } from "./capture";
import { fieldsBelow16px, sidewaysScrollers } from "./layout";
import { expect, test } from "./test";

/** The narrowest phone the web app is made for. */
export const NARROWEST_PHONE_WIDTH = 320;

/**
 * Checks what holds for every screen: nothing makes it scroll sideways, at the size it was
 * captured at and, on a phone, at the narrowest phone's width too; and on a phone, which may zoom
 * the page, no field is small enough for the browser to zoom into it on its own. The window gets
 * its size back afterwards.
 */
const expectScreenRules = async (page: Page, size: GallerySize, what: string) => {
  expect(await sidewaysScrollers(page), `${what} at ${size.width}px`).toEqual([]);
  if (!size.isPhone) {
    return;
  }
  expect(await fieldsBelow16px(page), `${what}: fields a phone zooms into`).toEqual([]);
  await page.setViewportSize({ width: NARROWEST_PHONE_WIDTH, height: size.height });
  try {
    await settle(page);
    expect(await sidewaysScrollers(page), `${what} at ${NARROWEST_PHONE_WIDTH}px`).toEqual([]);
  } finally {
    await page.setViewportSize({ width: size.width, height: size.height });
  }
};

/**
 * One test per gallery entry of an app: it opens every state the entry declares, in every theme
 * of the app, checks the texts that define the state and, where the entry asks for it, that
 * every control is in `window.maroniApi`, saves a screenshot, and checks the rules every screen
 * keeps (`expectScreenRules`). The project sets the size.
 */
export const describeEntries = (appName: GalleryAppName) => {
  const app = GALLERY_APPS[appName];
  for (const entry of galleryEntries(app)) {
    test(entry, async ({ page, gallerySize }) => {
      const { states, cataloged } = await entryStates(page, app, entry);
      for (const theme of app.themes) {
        for (const state of states) {
          await test.step(`${state.name}, ${theme}`, async () => {
            await captureState(
              page,
              app,
              { entry, state: state.name, theme, size: gallerySize },
              { texts: state.texts, cataloged }
            );
            await expectScreenRules(page, gallerySize, `${entry} ${state.name}, ${theme}`);
          });
        }
      }
    });
  }
};

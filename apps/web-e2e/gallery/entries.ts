import { GALLERY_APPS, type GalleryAppName, galleryEntries } from "./apps";
import { captureState, entryStates } from "./capture";
import { test } from "./test";

/**
 * One test per gallery entry of an app: it opens every state the entry declares, in every theme
 * of the app, checks the texts that define the state and, where the entry asks for it, that
 * every control is in `window.maroniApi`, and saves a screenshot. The project sets the size.
 */
export const describeEntries = (appName: GalleryAppName) => {
  const app = GALLERY_APPS[appName];
  for (const entry of galleryEntries(app)) {
    test(entry, async ({ page, gallerySize }) => {
      const { states, cataloged } = await entryStates(page, app, entry);
      for (const theme of app.themes) {
        for (const state of states) {
          await test.step(`${state.name}, ${theme}`, async () =>
            captureState(
              page,
              app,
              { entry, state: state.name, theme, size: gallerySize },
              { texts: state.texts, cataloged }
            ));
        }
      }
    });
  }
};

import { GALLERY_APPS } from "../apps";
import { entryStates, openState, settle } from "../capture";
import { unreadableText } from "../layout";
import { expect, test } from "../test";

// The smallest the Electron window gets (minWidth and minHeight in apps/desktop/public/electron.js).
const NARROWEST_WINDOW = { width: 1200, height: 900 };

for (const entry of ["signing-checks/operation", "signing-checks/sign-payload"]) {
  test(`${entry}: every address, hash and line of what is signed can be read in full`, async ({
    page,
    galleryApp,
  }) => {
    const { states } = await entryStates(page, GALLERY_APPS.desktop, entry);
    for (const size of [page.viewportSize(), NARROWEST_WINDOW]) {
      if (size !== null) {
        await page.setViewportSize(size);
      }
      for (const state of states) {
        await openState(
          page,
          galleryApp,
          { entry, state: state.name, theme: "desktop" },
          state.texts
        );
        await settle(page);
        expect(
          await unreadableText(page.getByRole("dialog")),
          `${entry} ${state.name} at ${size?.width ?? 0}px`
        ).toEqual([]);
      }
    }
  });
}

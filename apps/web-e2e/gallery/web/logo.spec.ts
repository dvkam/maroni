import { type Shot, openState, screenshot } from "../capture";
import { expectLogoDrawn, logoLayout } from "../logo";
import { expect, test } from "../test";

// The screens that show Maroni's logo, and its size there on a phone and on a wider window.
const PLACEMENTS = [
  {
    entry: "onboarding/welcome",
    state: "default",
    texts: ["Welcome to Maroni"],
    phone: 42,
    wide: 42,
  },
  {
    entry: "lock-screen/session-login",
    state: "password",
    texts: ["Welcome back!"],
    phone: 42,
    wide: 42,
  },
  { entry: "home/layout", state: "signed-in", texts: ["Main account"], phone: 42, wide: 48 },
] as const;

for (const theme of ["light", "dark"] as const) {
  for (const { entry, state, texts, phone, wide } of PLACEMENTS) {
    test(`the logo is drawn whole on ${entry}, ${theme}`, async ({
      page,
      galleryApp,
      gallerySize,
    }) => {
      const shot: Shot = { entry, state, theme, size: gallerySize };
      await openState(page, galleryApp, shot, texts);
      await screenshot(page, shot);
      const layout = await logoLayout(page);
      expectLogoDrawn(layout, gallerySize.isPhone ? phone : wide);
      // The symbol's near-black outline would vanish on a dark surface: there it sits on its tile.
      expect(layout.onTile, "the logo on its app-icon tile").toBe(theme === "dark");
    });
  }
}

import { type Shot, openState, screenshot } from "../capture";
import { sidewaysScrollers } from "../layout";
import { expect, test } from "../test";

// The lock screen of a tab that locked by itself (apps/web/src/views/SessionLogin/SessionLogin.tsx,
// apps/web/src/utils/lockWallet.ts).
const REASONS = [
  { state: "idle", text: "Maroni locked after 15 minutes without use." },
  { state: "locked-elsewhere", text: "Maroni was locked in another tab." },
] as const;

for (const { state, text } of REASONS) {
  for (const theme of ["light", "dark"] as const) {
    test(`the lock screen says why it locked: ${state}, ${theme}`, async ({
      page,
      galleryApp,
      gallerySize,
    }) => {
      const shot: Shot = { entry: "lock-screen/session-login", state, theme, size: gallerySize };
      await openState(page, galleryApp, shot, ["Welcome back!", text]);

      const reason = page.getByTestId("lock-screen-reason");
      await expect(reason).toHaveText(text);
      // Heard once by assistive technology, from the status; the line on screen is not read twice.
      await expect(page.getByRole("status")).toHaveText(text);
      await expect(reason).toHaveAttribute("aria-hidden", "true");

      // The line wraps inside the card at phone width, and nothing scrolls sideways.
      // The card is the parent of the header the line is in.
      const fits = await reason.evaluate(element => {
        const card = element.parentElement?.parentElement ?? document.body;
        const line = element.getBoundingClientRect();
        const box = card.getBoundingClientRect();
        return line.left >= box.left - 0.5 && line.right <= box.right + 0.5;
      });
      expect(fits, "the reason stays within the card").toBe(true);
      expect(
        await reason.evaluate(element => getComputedStyle(element).whiteSpace),
        "the reason wraps"
      ).toBe("normal");
      expect(await sidewaysScrollers(page)).toEqual([]);

      await screenshot(page, shot);
    });
  }
}

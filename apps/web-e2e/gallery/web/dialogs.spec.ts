import { openState, settle } from "../capture";
import { expectDialogCentred, expectTallDialogReachable } from "../layout";
import { test } from "../test";

for (const theme of ["light", "dark"] as const) {
  test(`a dialog taller than the window opens at its top and scrolls to its end, ${theme}`, async ({
    page,
    galleryApp,
  }) => {
    await openState(
      page,
      galleryApp,
      { entry: "signing-checks/sign-payload", state: "gated", theme },
      ["Signing this is not recommended"]
    );
    await settle(page);
    const dialog = page.getByRole("dialog");
    await expectTallDialogReachable(page, dialog, {
      close: dialog.getByRole("button", { name: "Close", exact: true }),
      last: dialog.getByRole("button", { name: "Sign", exact: true }),
    });
  });
}

test("a dialog that fits the window stays in the middle of it", async ({ page, galleryApp }) => {
  await openState(
    page,
    galleryApp,
    { entry: "commands/confirmation", state: "lock", theme: "light" },
    ["Allow this request?"]
  );
  await expectDialogCentred(page, page.getByRole("dialog"));
});

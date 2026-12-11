import { openState, settle } from "../capture";
import { expectDialogCentred, expectTallDialogReachable } from "../layout";
import { test } from "../test";

test("a dialog taller than the window opens at its top and scrolls to its end", async ({
  page,
  galleryApp,
}) => {
  await openState(
    page,
    galleryApp,
    { entry: "signing-checks/operation", state: "clear", theme: "desktop" },
    ["No problems found"]
  );
  await settle(page);
  const dialog = page.getByRole("dialog");
  await expectTallDialogReachable(page, dialog, {
    close: dialog.getByRole("button", { name: "Close", exact: true }),
    last: dialog.getByRole("button").last(),
  });
});

test("a dialog that fits the window stays in the middle of it", async ({ page, galleryApp }) => {
  await openState(
    page,
    galleryApp,
    { entry: "commands/confirmation", state: "lock", theme: "desktop" },
    ["Allow this request?"]
  );
  await expectDialogCentred(page, page.getByRole("dialog"));
});

import { expectAddressFieldOperable } from "../addressField";
import { DESKTOP_WINDOW } from "../apps";
import { openState } from "../capture";
import { expect, test } from "../test";

test("the address fields are named by their labels", async ({ page, galleryApp }) => {
  await openState(page, galleryApp, { entry: "send/tez-form", state: "empty", theme: "desktop" }, [
    "Preview",
  ]);
  for (const label of ["From", "To"]) {
    await expect(page.getByRole("textbox", { name: label, exact: true })).toBeVisible();
  }
});

test("the selected recipient is reached by Tab and cleared with Enter", async ({
  page,
  galleryApp,
}) => {
  await expectAddressFieldOperable(
    page,
    galleryApp,
    { entry: "send/tez-form", state: "to-savings", theme: "desktop", size: DESKTOP_WINDOW },
    { label: "To", texts: ["Preview", "Savings"] }
  );
});

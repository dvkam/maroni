import { expectAddressFieldOperable } from "../addressField";
import { openState } from "../capture";
import { expect, test } from "../test";

for (const theme of ["light", "dark"] as const) {
  test(`the recipient field is named by its label, ${theme}`, async ({ page, galleryApp }) => {
    await openState(page, galleryApp, { entry: "send/tez-form", state: "empty", theme }, [
      "Amount",
    ]);
    await expect(page.getByRole("textbox", { name: "To", exact: true })).toBeVisible();
  });

  test(`the selected recipient is reached by Tab and cleared with Enter, ${theme}`, async ({
    page,
    galleryApp,
    gallerySize,
  }) => {
    await expectAddressFieldOperable(
      page,
      galleryApp,
      { entry: "send/tez-form", state: "to-savings", theme, size: gallerySize },
      { label: "To", texts: ["Amount", "Savings"] }
    );
  });
}

import { checkPendingLocalRisk } from "../localWarning";
import { test } from "../test";

test("shows and gates local approval risk while simulation is pending", async ({
  page,
  galleryApp,
}, testInfo) => {
  await checkPendingLocalRisk(page, galleryApp, testInfo);
});

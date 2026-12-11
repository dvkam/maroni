import { captureSearchStates } from "../assetSearch";
import { test } from "../test";

test("the search palette finds tokens, says when nothing matches and moves with the arrow keys", async ({
  page,
  galleryApp,
  gallerySize,
}) => {
  await captureSearchStates(page, galleryApp, {
    entry: "asset-search/dialog",
    state: "twelve-tokens",
    theme: "dark",
    size: gallerySize,
  });
});

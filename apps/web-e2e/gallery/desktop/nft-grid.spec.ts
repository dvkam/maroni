import { openState, settle } from "../capture";
import { expect, test } from "../test";

// The NFT gallery renders every tile up to 80 NFTs and windows the rows of a longer one
// (NFTS_WINDOW_THRESHOLD in apps/desktop/src/views/nfts/NFTGallery.tsx).
for (const { state, first } of [
  { state: "eight-nfts", first: "Gallery NFT #7" },
  { state: "four-thousand-nfts", first: "Gallery NFT #0" },
]) {
  test(`every NFT tile shows its own picture inside the grid, ${state}`, async ({
    page,
    galleryApp,
  }) => {
    await openState(page, galleryApp, { entry: "nfts/gallery", state, theme: "desktop" }, [first]);
    await expect(page.getByTestId("nft-image").first()).toBeVisible();
    await settle(page);

    const misplaced = await page.getByTestId("nft-card").evaluateAll(cards =>
      cards.flatMap(card => {
        const name = card.querySelector("[data-testid=nft-card-name]")?.textContent ?? "";
        const tile = card.getBoundingClientRect();
        const grid = card.parentElement?.getBoundingClientRect();
        const problems: string[] = [];
        if (grid === undefined || tile.left < grid.left || tile.right > grid.right) {
          problems.push(`${name}: the tile runs past the grid`);
        }
        for (const image of card.querySelectorAll("img")) {
          const picture = image.getBoundingClientRect();
          if (
            picture.left < tile.left ||
            picture.right > tile.right ||
            picture.top < tile.top ||
            picture.bottom > tile.bottom
          ) {
            problems.push(`${name}: a picture lies outside the tile`);
          }
        }
        return problems;
      })
    );
    expect(misplaced).toEqual([]);
  });
}

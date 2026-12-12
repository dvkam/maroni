import { DESKTOP_WINDOW } from "../apps";
import { type Shot, openState, screenshot, settle } from "../capture";
import { expect, test } from "../test";

test("an NFT tile opens from the keyboard and gets the focus back when its drawer closes", async ({
  page,
  galleryApp,
}) => {
  const shot: Shot = {
    entry: "nfts/gallery",
    state: "eight-nfts",
    theme: "desktop",
    size: DESKTOP_WINDOW,
  };
  await openState(page, galleryApp, shot, ["Gallery NFT #7"]);
  await settle(page);
  const firstTile = page.getByTestId("nft-card").first();
  const name = (await firstTile.getByTestId("nft-card-name").textContent()) ?? "";
  const open = firstTile.getByRole("button", { name, exact: true });

  // From the control before the gallery, Tab reaches the tile before the owner's pill in it. (The
  // side menu's Operations link, on the way from the top, asks the network for the history.)
  await page.getByTestId("account-filter").focus();
  for (let stop = 0; stop < 40; stop++) {
    await page.keyboard.press("Tab");
    if (await firstTile.evaluate(tile => tile.contains(document.activeElement))) {
      break;
    }
  }
  await expect(open, "the tile's own button has the focus").toBeFocused();
  const ring = await open.evaluate(button => {
    const after = getComputedStyle(button, "::after");
    const box = button.closest("[data-testid^=nft-card]")?.getBoundingClientRect();
    return { style: after.outlineStyle, width: after.outlineWidth, tile: box?.width ?? 0 };
  });
  expect(ring.style, "the focus ring").toBe("solid");
  expect(ring.width).toBe("2px");
  await settle(page);
  await screenshot(page, { ...shot, state: "tile-focused" });

  // The pill stays a button of its own, above the tile's.
  const pill = firstTile.getByTestId("address-pill");
  const pillOnTop = await pill.evaluate(element => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top !== null && element.contains(top);
  });
  expect(pillOnTop, "the owner's pill is not covered by the tile").toBe(true);

  for (const key of ["Enter", "Space"]) {
    await open.focus();
    await page.keyboard.press(key);
    const drawer = page.getByRole("dialog");
    await expect(drawer, `${key} opens the NFT's drawer`).toBeVisible();
    await expect(drawer.getByText(name).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(open, `after ${key}, the focus is back on the tile`).toBeFocused();
  }
});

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
